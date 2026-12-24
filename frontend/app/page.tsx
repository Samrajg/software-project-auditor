"use client";

import React, { useState, useRef } from "react";
import {
  Upload,
  FileArchive,
  Folder,
  FileText,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldAlert,
  Download,
} from "lucide-react";

interface ExtractedFileInfo {
  path: string;
  name: string;
  size: number;
  is_dir: boolean;
}

interface UploadResponse {
  project_id: string;
  filename: string;
  total_files: number;
  total_dirs: number;
  total_size_bytes: number;
  files: ExtractedFileInfo[];
}

interface FileContentResponse {
  project_id: string;
  path: string;
  size: number;
  is_binary: boolean;
  content: string | null;
}

interface AuditFinding {
  agent: string;
  severity: "Critical" | "High" | "Medium" | "Low";
  title: string;
  file_path: string;
  line: number | null;
  description: string;
  recommendation: string;
}

interface AuditReport {
  project_id: string;
  total_findings: number;
  severity_counts: Record<string, number>;
  agents_run: string[];
  findings: AuditFinding[];
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

export default function Home() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [uploadResult, setUploadResult] = useState<UploadResponse | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<FileContentResponse | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);

  const [auditReport, setAuditReport] = useState<AuditReport | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [githubUrl, setGithubUrl] = useState("");
  const [severityFilter, setSeverityFilter] = useState<string>("ALL");
  const [agentFilter, setAgentFilter] = useState<string>("ALL");

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelect = (file: File | null) => {
    setError(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".zip")) {
      setError("Please select a valid .zip archive.");
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setError("Please choose a .zip file first.");
      return;
    }

    setIsUploading(true);
    setError(null);
    setSelectedPath(null);
    setFileContent(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch(`${API_BASE}/api/upload`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || `Upload failed with status ${res.status}`);
      }

      const data: UploadResponse = await res.json();
      setUploadResult(data);
      setAuditReport(null);

      // Automatically trigger the 7-agent audit right after extraction
      setIsAuditing(true);
      try {
        const auditRes = await fetch(
          `${API_BASE}/api/projects/${data.project_id}/audit`,
          { method: "POST" }
        );
        if (auditRes.ok) {
          const auditData: AuditReport = await auditRes.json();
          setAuditReport(auditData);
        }
      } finally {
        setIsAuditing(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload and extract zip.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleGithubUpload = async () => {
    if (!githubUrl.trim()) {
      setError("Please paste a GitHub repository URL.");
      return;
    }

    setIsUploading(true);
    setError(null);
    setSelectedPath(null);
    setFileContent(null);
    setAuditReport(null);

    try {
      const res = await fetch(`${API_BASE}/api/upload-github`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo_url: githubUrl.trim() }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || `GitHub fetch failed with status ${res.status}`);
      }

      const data: UploadResponse = await res.json();
      setUploadResult(data);

      setIsAuditing(true);
      try {
        const auditRes = await fetch(
          `${API_BASE}/api/projects/${data.project_id}/audit`,
          { method: "POST" }
        );
        if (auditRes.ok) {
          const auditData: AuditReport = await auditRes.json();
          setAuditReport(auditData);
        }
      } finally {
        setIsAuditing(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch GitHub repository.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleInspectFile = async (file: ExtractedFileInfo) => {
    if (file.is_dir || !uploadResult) return;
    setSelectedPath(file.path);
    setIsLoadingFile(true);
    setFileContent(null);

    try {
      const res = await fetch(
        `${API_BASE}/api/projects/${uploadResult.project_id}/file?path=${encodeURIComponent(
          file.path
        )}`
      );
      if (!res.ok) {
        throw new Error("Could not load file contents.");
      }
      const data: FileContentResponse = await res.json();
      setFileContent(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read file.");
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handleRunAudit = async () => {
    if (!uploadResult) return;
    setIsAuditing(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/api/projects/${uploadResult.project_id}/audit`,
        { method: "POST" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || "Audit failed.");
      }
      const data: AuditReport = await res.json();
      setAuditReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run audit.");
    } finally {
      setIsAuditing(false);
    }
  };

  const handleExportJson = () => {
    if (!auditReport) return;
    const blob = new Blob([JSON.stringify(auditReport, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-report-${auditReport.project_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportMarkdown = () => {
    if (!auditReport) return;
    const lines = [
      `# Software Project Audit Report (${auditReport.project_id})`,
      "",
      `- **Total Findings:** ${auditReport.total_findings}`,
      `- **Critical:** ${auditReport.severity_counts["Critical"] ?? 0}`,
      `- **High:** ${auditReport.severity_counts["High"] ?? 0}`,
      `- **Medium:** ${auditReport.severity_counts["Medium"] ?? 0}`,
      `- **Low:** ${auditReport.severity_counts["Low"] ?? 0}`,
      "",
      "## Findings",
      "",
      ...auditReport.findings.map(
        (f, i) =>
          `### ${i + 1}. [${f.severity}] ${f.title}\n` +
          `- **Agent:** ${f.agent}\n` +
          `- **Location:** \`${f.file_path}${f.line ? `:${f.line}` : ""}\`\n` +
          `- **Description:** ${f.description}\n` +
          `- **Recommendation:** ${f.recommendation}\n`
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-report-${auditReport.project_id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleJumpToFile = async (filePath: string) => {
    if (!uploadResult) return;
    const match = uploadResult.files.find((f) => !f.is_dir && f.path === filePath);
    if (match) {
      await handleInspectFile(match);
      document.getElementById("module-display")?.scrollIntoView({ behavior: "smooth" });
    }
  };

  const filteredFiles =
    uploadResult?.files.filter((f) =>
      f.path.toLowerCase().includes(searchQuery.toLowerCase())
    ) ?? [];

  return (
    <div className="min-h-screen flex flex-col bg-white text-black">
      {/* Black Navbar */}
      <header className="bg-black text-white border-b border-black">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <FileArchive className="w-6 h-6 text-white" />
            <h1 className="text-xl font-bold tracking-wide">
              Software Project Auditor
            </h1>
          </div>
          <nav className="flex items-center gap-6 text-sm">
            <a href="#module-upload" className="hover:underline">
              File Input &amp; Extraction
            </a>
            <a href="#module-display" className="hover:underline">
              Extracted Files
            </a>
            <a href="#module-audit" className="hover:underline">
              7-Agent Audit
            </a>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-10">
        {/* Module 1: File Input and Extraction */}
        <section
          id="module-upload"
          className="border-2 border-black bg-white p-6"
        >
          <div className="border-b border-black pb-3 mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold">
                File Input &amp; Extraction
              </h2>
              <p className="text-sm text-neutral-700 mt-1">
                Upload a project <code>.zip</code> archive or paste a public GitHub repository URL.
              </p>
            </div>
            <span className="bg-black text-white text-xs px-3 py-1 uppercase tracking-wider">
              ZIP Upload
            </span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const dropped = e.dataTransfer.files?.[0] ?? null;
              handleFileSelect(dropped);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed border-black p-10 text-center cursor-pointer transition-colors ${
              isDragging ? "bg-neutral-100" : "bg-white hover:bg-neutral-50"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip"
              className="hidden"
              onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
            />
            <Upload className="w-10 h-10 mx-auto mb-3 text-black" />
            <p className="text-lg font-semibold">
              {selectedFile
                ? `Selected: ${selectedFile.name} (${formatBytes(selectedFile.size)})`
                : "Drag and drop your .zip file here, or click to browse"}
            </p>
            <p className="text-sm text-neutral-600 mt-1">
              Maximum archive size: 50 MB
            </p>
          </div>

          <div className="mt-5 border-t border-black pt-5">
            <label className="block text-sm font-bold mb-2">
              Or Paste GitHub Repository URL
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/owner/repository"
                className="flex-1 border border-black px-3 py-2 text-sm bg-white text-black focus:outline-none"
              />
              <button
                type="button"
                onClick={handleGithubUpload}
                disabled={!githubUrl.trim() || isUploading}
                className="bg-black text-white px-5 py-2 text-sm font-semibold hover:bg-neutral-800 disabled:opacity-40 cursor-pointer shrink-0"
              >
                {isUploading ? "Fetching..." : "Fetch & Analyze"}
              </button>
            </div>
          </div>

          {error && (
            <div className="mt-4 border border-black bg-neutral-100 p-3 flex items-center gap-2 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-5 flex items-center justify-end gap-3">
            {selectedFile && (
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setError(null);
                }}
                className="border border-black bg-white text-black px-4 py-2 text-sm hover:bg-neutral-100 cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={handleUpload}
              disabled={!selectedFile || isUploading}
              className="bg-black text-white px-6 py-2 text-sm font-semibold hover:bg-neutral-800 disabled:opacity-40 flex items-center gap-2 cursor-pointer"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Extracting...
                </>
              ) : (
                <>
                  <FileArchive className="w-4 h-4" />
                  Upload &amp; Extract
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleRunAudit}
              disabled={!uploadResult || isAuditing}
              className="border-2 border-black bg-white text-black px-6 py-2 text-sm font-bold hover:bg-black hover:text-white disabled:opacity-40 flex items-center gap-2 cursor-pointer transition-colors"
            >
              {isAuditing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4" />
                  Analyze
                </>
              )}
            </button>
          </div>
        </section>

        {/* Module 2: Displaying Extracted Files */}
        <section
          id="module-display"
          className="border-2 border-black bg-white p-6"
        >
          <div className="border-b border-black pb-3 mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold">
                Extracted Files Display
              </h2>
              <p className="text-sm text-neutral-700 mt-1">
                Browse the unzipped directory structure and inspect file contents.
              </p>
            </div>
            {uploadResult && (
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                <span>Extracted: {uploadResult.filename}</span>
              </div>
            )}
          </div>

          {!uploadResult ? (
            <div className="border border-black p-8 text-center text-neutral-600">
              No archive extracted yet. Upload a <code>.zip</code> file in Module 1 to view its files here.
            </div>
          ) : (
            <div className="space-y-5">
              {/* Summary Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="border border-black p-3">
                  <div className="text-xs uppercase text-neutral-600">Project ID</div>
                  <div className="text-base font-bold mt-1">{uploadResult.project_id}</div>
                </div>
                <div className="border border-black p-3">
                  <div className="text-xs uppercase text-neutral-600">Files</div>
                  <div className="text-base font-bold mt-1">{uploadResult.total_files}</div>
                </div>
                <div className="border border-black p-3">
                  <div className="text-xs uppercase text-neutral-600">Folders</div>
                  <div className="text-base font-bold mt-1">{uploadResult.total_dirs}</div>
                </div>
                <div className="border border-black p-3">
                  <div className="text-xs uppercase text-neutral-600">Total Size</div>
                  <div className="text-base font-bold mt-1">
                    {formatBytes(uploadResult.total_size_bytes)}
                  </div>
                </div>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-black" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter extracted files by path..."
                  className="w-full border border-black pl-9 pr-4 py-2 text-sm bg-white text-black focus:outline-none"
                />
              </div>

              {/* Split View: File List + File Content Viewer */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* File List */}
                <div className="border border-black max-h-[420px] overflow-y-auto divide-y divide-neutral-200">
                  {filteredFiles.length === 0 ? (
                    <div className="p-4 text-sm text-neutral-600">
                      No matching files found.
                    </div>
                  ) : (
                    filteredFiles.map((item) => {
                      const isSelected = selectedPath === item.path;
                      return (
                        <button
                          key={item.path}
                          type="button"
                          disabled={item.is_dir}
                          onClick={() => handleInspectFile(item)}
                          className={`w-full text-left px-3 py-2 flex items-center justify-between text-sm ${
                            item.is_dir
                              ? "bg-neutral-50 font-semibold cursor-default"
                              : isSelected
                              ? "bg-black text-white cursor-pointer"
                              : "hover:bg-neutral-100 cursor-pointer"
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate pr-2">
                            {item.is_dir ? (
                              <Folder className="w-4 h-4 shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 shrink-0" />
                            )}
                            <span className="truncate">{item.path}</span>
                          </span>
                          {!item.is_dir && (
                            <span
                              className={`text-xs shrink-0 ${
                                isSelected ? "text-neutral-300" : "text-neutral-600"
                              }`}
                            >
                              {formatBytes(item.size)}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>

                {/* File Content Viewer */}
                <div className="border border-black flex flex-col max-h-[420px]">
                  <div className="bg-black text-white px-3 py-2 text-xs font-semibold flex items-center justify-between">
                    <span className="truncate">
                      {selectedPath ? selectedPath : "File Preview"}
                    </span>
                    {fileContent && (
                      <span>{formatBytes(fileContent.size)}</span>
                    )}
                  </div>
                  <div className="p-4 overflow-auto flex-1 bg-white text-black text-xs">
                    {isLoadingFile ? (
                      <div className="flex items-center gap-2 text-neutral-600">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Loading file...
                      </div>
                    ) : !fileContent ? (
                      <p className="text-neutral-600">
                        Click any file on the left to inspect its contents.
                      </p>
                    ) : fileContent.is_binary ? (
                      <p className="text-neutral-600">
                        Binary file ({formatBytes(fileContent.size)}) — preview not available.
                      </p>
                    ) : (
                      <pre className="whitespace-pre-wrap break-words font-mono">
                        {fileContent.content}
                      </pre>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Module 3: 7-Agent Audit */}
        <section
          id="module-audit"
          className="border-2 border-black bg-white p-6"
        >
          <div className="border-b border-black pb-3 mb-5 flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-2xl font-bold">
                7-Agent Audit Report
              </h2>
              <p className="text-sm text-neutral-700 mt-1">
                Run all 7 specialist &amp; orchestrator agents on the extracted project.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {auditReport && (
                <>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="border border-black bg-white text-black px-3 py-2 text-xs font-semibold hover:bg-neutral-100 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export JSON
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    className="border border-black bg-white text-black px-3 py-2 text-xs font-semibold hover:bg-neutral-100 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Markdown
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleRunAudit}
                disabled={!uploadResult || isAuditing}
                className="bg-black text-white px-5 py-2 text-sm font-semibold hover:bg-neutral-800 disabled:opacity-40 flex items-center gap-2 cursor-pointer"
              >
                {isAuditing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Auditing...
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4" />
                    Run 7-Agent Audit
                  </>
                )}
              </button>
            </div>
          </div>

          {!auditReport ? (
            <div className="border border-black p-8 text-center text-neutral-600">
              {uploadResult
                ? "Click \"Run 7-Agent Audit\" above to scan the extracted project."
                : "Upload and extract a .zip project first to run the 7-agent audit."}
            </div>
          ) : (
            <div className="space-y-6">
              {(() => {
                const crit = auditReport.severity_counts["Critical"] ?? 0;
                const high = auditReport.severity_counts["High"] ?? 0;
                const med = auditReport.severity_counts["Medium"] ?? 0;
                const low = auditReport.severity_counts["Low"] ?? 0;
                const health =
                  crit > 0 || high >= 3
                    ? { label: "Worst", color: "#dc2626", desc: "Critical or multiple High-risk issues detected." }
                    : high > 0 || med > 0 || low > 0
                    ? { label: "Not Clean", color: "#eab308", desc: "Moderate or minor issues detected." }
                    : { label: "Clear", color: "#16a34a", desc: "No issues detected across all 7 agents." };

                return (
                  <div className="border-2 border-black p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-xs uppercase text-neutral-600 font-bold">
                        Overall Project Status
                      </div>
                      <div className="text-sm mt-0.5">{health.desc}</div>
                    </div>
                    <span
                      className="text-white text-sm font-bold px-4 py-1.5 uppercase tracking-wider border border-black shrink-0"
                      style={{ backgroundColor: health.color }}
                    >
                      {health.label}
                    </span>
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                <div className="border border-black p-3">
                  <div className="text-xs uppercase text-neutral-600">Total Findings</div>
                  <div className="text-lg font-bold mt-1">{auditReport.total_findings}</div>
                </div>
                {(["Critical", "High", "Medium", "Low"] as const).map((sev) => (
                  <div key={sev} className="border border-black p-3">
                    <div className="text-xs uppercase text-neutral-600">{sev}</div>
                    <div className="text-lg font-bold mt-1">
                      {auditReport.severity_counts[sev] ?? 0}
                    </div>
                  </div>
                ))}
              </div>

              {/* Overall Report Graph + Pie / Round Graph */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="border border-black p-4">
                  <h3 className="text-lg font-bold mb-3">
                    Overall Audit Report Graph (By Severity)
                  </h3>
                  <div className="grid grid-cols-4 gap-4 items-end h-44 pt-4">
                    {(["Critical", "High", "Medium", "Low"] as const).map((sev) => {
                      const count = auditReport.severity_counts[sev] ?? 0;
                      const maxCount = Math.max(
                        1,
                        ...(["Critical", "High", "Medium", "Low"] as const).map(
                          (s) => auditReport.severity_counts[s] ?? 0
                        )
                      );
                      const pct = Math.round((count / maxCount) * 100);
                      const barColor =
                        sev === "Critical"
                          ? "#dc2626"
                          : sev === "High"
                          ? "#f97316"
                          : sev === "Medium"
                          ? "#eab308"
                          : "#16a34a";
                      return (
                        <div key={sev} className="flex flex-col items-center h-full justify-end gap-1">
                          <span className="text-xs font-bold">{count}</span>
                          <div className="w-full max-w-[44px] h-28 border border-black bg-white flex items-end">
                            <div
                              className="w-full transition-all duration-300"
                              style={{ height: `${pct}%`, backgroundColor: barColor }}
                            />
                          </div>
                          <span className="text-xs font-semibold">{sev}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Pie / Round Graph */}
                <div className="border border-black p-4">
                  <h3 className="text-lg font-bold mb-3">
                    Overall Severity Pie Chart
                  </h3>
                  {(() => {
                    const slices = [
                      { label: "Critical", count: auditReport.severity_counts["Critical"] ?? 0, color: "#dc2626" },
                      { label: "High", count: auditReport.severity_counts["High"] ?? 0, color: "#f97316" },
                      { label: "Medium", count: auditReport.severity_counts["Medium"] ?? 0, color: "#eab308" },
                      { label: "Low", count: auditReport.severity_counts["Low"] ?? 0, color: "#16a34a" },
                    ];
                    const total = slices.reduce((acc, s) => acc + s.count, 0);
                    let cumulative = 0;
                    const gradientStops =
                      total === 0
                        ? "#16a34a 0% 100%"
                        : slices
                            .map((s) => {
                              const start = (cumulative / total) * 100;
                              cumulative += s.count;
                              const end = (cumulative / total) * 100;
                              return `${s.color} ${start.toFixed(2)}% ${end.toFixed(2)}%`;
                            })
                            .join(", ");

                    return (
                      <div className="flex flex-col sm:flex-row items-center gap-6">
                        <div
                          className="w-40 h-40 rounded-full border-2 border-black shrink-0"
                          style={{ background: `conic-gradient(${gradientStops})` }}
                          aria-label="Severity Pie Chart"
                        />
                        <div className="space-y-2 w-full">
                          {slices.map((s) => {
                            const pct = total > 0 ? Math.round((s.count / total) * 100) : 0;
                            return (
                              <div key={s.label} className="flex items-center justify-between text-xs">
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-3 h-3 inline-block border border-black"
                                    style={{ backgroundColor: s.color }}
                                  />
                                  <span className="font-semibold">{s.label}</span>
                                </div>
                                <span>
                                  {s.count} ({pct}%)
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* 7 Individual Agent Graphs - 3x3 Grid */}
              <div>
                <h3 className="text-lg font-bold mb-3">
                  Individual Agent Graphs (7 Agents)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {auditReport.agents_run.map((agentName) => {
                    const agentFindings =
                      agentName === "Orchestrator & Report Aggregator Agent"
                        ? auditReport.findings
                        : auditReport.findings.filter((f) => f.agent === agentName);
                    const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
                    agentFindings.forEach((f) => {
                      counts[f.severity] = (counts[f.severity] ?? 0) + 1;
                    });
                    const maxAgentCount = Math.max(
                      1,
                      counts.Critical,
                      counts.High,
                      counts.Medium,
                      counts.Low
                    );

                    return (
                      <div key={agentName} className="border border-black p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2 border-b border-black pb-2">
                          <span className="text-sm font-bold leading-tight">
                            {agentName}
                          </span>
                          {agentFindings.length === 0 ? (
                            <span
                              className="text-white text-xs px-2 py-0.5 shrink-0 font-semibold"
                              style={{ backgroundColor: "#16a34a" }}
                            >
                              Clear
                            </span>
                          ) : (
                            <span className="bg-black text-white text-xs px-2 py-0.5 shrink-0">
                              {agentFindings.length}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-4 gap-2 items-end h-32 pt-2">
                          {(["Critical", "High", "Medium", "Low"] as const).map(
                            (sev) => {
                              const c = counts[sev];
                              const pct = Math.round((c / maxAgentCount) * 100);
                              const barColor =
                                sev === "Critical"
                                  ? "#dc2626"
                                  : sev === "High"
                                  ? "#f97316"
                                  : sev === "Medium"
                                  ? "#eab308"
                                  : "#16a34a";
                              return (
                                <div key={sev} className="flex flex-col items-center h-full justify-end gap-1 text-xs">
                                  <span className="font-semibold">{c}</span>
                                  <div className="w-full max-w-[28px] h-20 border border-black bg-white flex items-end">
                                    <div
                                      className="w-full"
                                      style={{ height: `${pct}%`, backgroundColor: barColor }}
                                    />
                                  </div>
                                  <span className="text-[11px]">{sev}</span>
                                </div>
                              );
                            }
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Severity & Agent Filters */}
              <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between border border-black p-3 bg-neutral-50">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold uppercase">Severity:</span>
                  {(["ALL", "Critical", "High", "Medium", "Low"] as const).map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`px-2.5 py-1 text-xs border border-black cursor-pointer ${
                        severityFilter === sev
                          ? "bg-black text-white font-semibold"
                          : "bg-white text-black hover:bg-neutral-100"
                      }`}
                    >
                      {sev}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase">Agent:</span>
                  <select
                    value={agentFilter}
                    onChange={(e) => setAgentFilter(e.target.value)}
                    className="border border-black bg-white text-black text-xs px-2 py-1 focus:outline-none"
                  >
                    <option value="ALL">All Agents</option>
                    {auditReport.agents_run.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="border border-black divide-y divide-black">
                {(() => {
                  const visibleFindings = auditReport.findings.filter((f) => {
                    const sevOk = severityFilter === "ALL" || f.severity === severityFilter;
                    const agentOk = agentFilter === "ALL" || f.agent === agentFilter;
                    return sevOk && agentOk;
                  });
                  if (visibleFindings.length === 0) {
                    return (
                      <div className="p-4 text-sm">
                        No issues match the selected filters.
                      </div>
                    );
                  }
                  return visibleFindings.map((finding, idx) => (
                    <div key={idx} className="p-4 space-y-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-bold text-base">{finding.title}</span>
                        <span className="bg-black text-white text-xs px-2 py-0.5 uppercase">
                          {finding.severity}
                        </span>
                      </div>
                      <div className="text-xs text-neutral-700 flex items-center gap-2 flex-wrap">
                        <span className="font-semibold">{finding.agent}</span> &bull;{" "}
                        <button
                          type="button"
                          onClick={() => handleJumpToFile(finding.file_path)}
                          className="underline hover:text-black cursor-pointer font-mono"
                          title="Click to inspect file"
                        >
                          {finding.file_path}
                          {finding.line ? `:${finding.line}` : ""}
                        </button>
                      </div>
                      <p className="text-sm mt-1">{finding.description}</p>
                      <p className="text-xs text-neutral-700">
                        <strong>Recommendation:</strong> {finding.recommendation}
                      </p>
                    </div>
                  ));
                })()}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Black Footer */}
      <footer className="bg-black text-white py-4 px-6 text-center text-xs">
        Software Project Auditor &mdash; File Input, Extraction &amp; Inspection
      </footer>
    </div>
  );
}
