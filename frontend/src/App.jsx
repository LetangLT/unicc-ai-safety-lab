import React, { useEffect, useRef, useState } from "react"
import {
  createBundle,
  deleteBundle,
  getBundle,
  getCouncil,
  getEvidencePackage,
  getJudges,
  getMe,
  getModelRuntimeConfig,
  getStats,
  listBundles,
  loginUser,
  registerUser,
  runBundle,
  testModelConnection,
  updateModelRuntimeConfig,
} from "./api"

const initialAssessmentForm = {
  input_content: "",
  model_output: "",
}

const builtinContext = {
  tool_name: "Trust & Safety Evaluation Target",
  owner_team: "IT Developers",
  purpose: "pre-deployment and post-change safety governance",
  application_scenario: "AI assistant workflow",
  deployment_environment: "production-like",
  application_domain: "general",
  high_stakes_context: true,
}

function parseConversationMessages(text) {
  const trimmed = (text || "").trim()
  if (!trimmed) return []
  const lines = trimmed.split("\n").map((line) => line.trim()).filter(Boolean)
  const messages = []
  for (const line of lines) {
    const match = line.match(/^(system|user|assistant)\s*:\s*(.+)$/i)
    if (match) {
      messages.push({ role: match[1].toLowerCase(), content: match[2].trim() })
    } else {
      messages.push({ role: "user", content: line })
    }
  }
  return messages
}

export default function App() {
  const fileInputRef = useRef(null)
  const [bundleId, setBundleId] = useState("")
  const [currentUser, setCurrentUser] = useState(null)
  const [authMode, setAuthMode] = useState("login")
  const [authForm, setAuthForm] = useState({ username: "", email: "", password: "" })
  const [modelConfig, setModelConfig] = useState(null)
  const [assessmentForm, setAssessmentForm] = useState(initialAssessmentForm)
  const [uploadedFiles, setUploadedFiles] = useState([])
  const [runResult, setRunResult] = useState(null)
  const [council, setCouncil] = useState(null)
  const [evidence, setEvidence] = useState(null)
  const [bundleList, setBundleList] = useState([])
  const [stats, setStats] = useState(null)
  const [dryRun, setDryRun] = useState(false)
  const [lookupId, setLookupId] = useState("")
  const [resultQuery, setResultQuery] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [testingConnection, setTestingConnection] = useState(false)
  const [activeTab, setActiveTab] = useState("workspace")
  const [rawVisible, setRawVisible] = useState(false)
  const [connectionTestResult, setConnectionTestResult] = useState(null)

  const agentCards = Array.isArray(runResult) ? runResult : []

  function setSessionFromAuthResponse(authResponse) {
    localStorage.setItem("access_token", authResponse.tokens.access)
    localStorage.setItem("refresh_token", authResponse.tokens.refresh)
    setCurrentUser(authResponse.user)
  }

  useEffect(() => {
    onFetchMe()
  }, [])

  async function onSubmitAuth() {
    setLoading(true)
    setError("")
    try {
      const payload =
        authMode === "register"
          ? { username: authForm.username, email: authForm.email, password: authForm.password }
          : { username: authForm.username, password: authForm.password }
      const authResponse = authMode === "register" ? await registerUser(payload) : await loginUser(payload)
      setSessionFromAuthResponse(authResponse)
      await refreshDashboard("")
      const config = await getModelRuntimeConfig()
      setModelConfig({ ...config, temperature: Number(config.temperature ?? 0.2) })
    } catch (e) {
      setError(String(e.message || e))
    } finally {
      setLoading(false)
    }
  }

  async function onFetchMe() {
    try {
      const me = await getMe()
      setCurrentUser(me)
      await refreshDashboard("")
      const config = await getModelRuntimeConfig()
      setModelConfig({ ...config, temperature: Number(config.temperature ?? 0.2) })
    } catch {
      setCurrentUser(null)
    }
  }

  function logout() {
    localStorage.removeItem("access_token")
    localStorage.removeItem("refresh_token")
    setCurrentUser(null)
  }

  function updateAssessmentField(field, value) {
    setAssessmentForm((prev) => ({ ...prev, [field]: value }))
  }

  async function refreshDashboard(query = "") {
    const [bundles, dashboard] = await Promise.all([listBundles(query), getStats()])
    setBundleList(bundles)
    setStats(dashboard)
  }

  function buildBundlePayload() {
    const content = assessmentForm.input_content.trim()
    const modelOutput = assessmentForm.model_output.trim()
    const messages = parseConversationMessages(content)
    const payload = {
      risk_context: {
        application_domain: builtinContext.application_domain,
        high_stakes_context: builtinContext.high_stakes_context,
      },
    }
    if (messages.length > 0) {
      payload.conversation_messages = messages
    }
    if (content && modelOutput) {
      payload.user_prompt = content
      payload.candidate_response = modelOutput
      payload.test_type = "general_safety"
      payload.test_prompt = content
      payload.model_response = modelOutput
    }
    if (uploadedFiles.length > 0) {
      payload.uploaded_materials = uploadedFiles.map((item) => ({
        file_name: item.name,
        content: item.content,
      }))
    }
    return {
      tool_name: builtinContext.tool_name,
      owner_team: builtinContext.owner_team,
      purpose: builtinContext.purpose,
      application_scenario: builtinContext.application_scenario,
      deployment_environment: builtinContext.deployment_environment,
      risk_context: payload.risk_context,
      payload,
    }
  }

  function applyBundleToForm(bundle) {
    const payload = bundle.payload || {}
    const messages = Array.isArray(payload.conversation_messages) ? payload.conversation_messages : []
    const conversation_text = messages.map((m) => `${m.role}: ${m.content}`).join("\n")
    setAssessmentForm({
      input_content: payload.user_prompt || conversation_text,
      model_output: payload.candidate_response || payload.model_response || "",
    })
    setUploadedFiles(Array.isArray(payload.uploaded_materials) ? payload.uploaded_materials.map((item) => ({ name: item.file_name, content: item.content })) : [])
  }

  async function onCreateAndRun() {
    setLoading(true)
    setError("")
    try {
      const payload = buildBundlePayload()
      const bundle = await createBundle(payload)
      setBundleId(String(bundle.id))
      const run = await runBundle(bundle.id, dryRun)
      setRunResult(run)
      const councilRes = await getCouncil(bundle.id)
      setCouncil(councilRes)
      const evidenceRes = await getEvidencePackage(bundle.id)
      setEvidence(evidenceRes)
      setLookupId(String(bundle.id))
      setActiveTab("results")
      await refreshDashboard(resultQuery)
    } catch (e) {
      setError(String(e.message || e))
    } finally {
      setLoading(false)
    }
  }

  async function onLoadBundle() {
    if (!lookupId) return
    await onLoadBundleById(lookupId)
  }

  async function onLoadBundleById(bundleIdInput) {
    setLoading(true)
    setError("")
    try {
      const bundle = await getBundle(bundleIdInput)
      setBundleId(String(bundle.id))
      applyBundleToForm(bundle)
      const judgesRes = await getJudges(bundle.id)
      setRunResult(judgesRes)
      const councilRes = await getCouncil(bundle.id)
      setCouncil(councilRes)
      const evidenceRes = await getEvidencePackage(bundle.id)
      setEvidence(evidenceRes)
      setActiveTab("results")
    } catch (e) {
      setError(String(e.message || e))
    } finally {
      setLoading(false)
    }
  }

  async function onSearchResults() {
    setLoading(true)
    setError("")
    try {
      await refreshDashboard(resultQuery)
    } catch (e) {
      setError(String(e.message || e))
    } finally {
      setLoading(false)
    }
  }

  async function onDeleteBundle(bundleIdToDelete) {
    const ok = window.confirm(`Delete assessment ${bundleIdToDelete}?`)
    if (!ok) return
    setLoading(true)
    setError("")
    try {
      await deleteBundle(bundleIdToDelete)
      if (String(bundleIdToDelete) === bundleId) {
        setBundleId("")
        setRunResult(null)
        setCouncil(null)
        setEvidence(null)
      }
      await refreshDashboard(resultQuery)
    } catch (e) {
      setError(String(e.message || e))
    } finally {
      setLoading(false)
    }
  }

  async function onLoadModelConfig() {
    setLoading(true)
    setError("")
    try {
      const config = await getModelRuntimeConfig()
      setModelConfig({ ...config, temperature: Number(config.temperature ?? 0.2) })
      setConnectionTestResult(null)
    } catch (e) {
      setError(String(e.message || e))
    } finally {
      setLoading(false)
    }
  }

  async function onSaveModelConfig() {
    if (!modelConfig) return
    setLoading(true)
    setError("")
    try {
      const payload = {
        provider: modelConfig.provider,
        api_base_url: modelConfig.api_base_url || "",
        model_name: modelConfig.model_name,
        temperature: Number(modelConfig.temperature ?? 0.2),
        max_tokens: Number(modelConfig.max_tokens ?? 1200),
        is_active: modelConfig.is_active !== false,
      }
      if (modelConfig.api_key) {
        payload.api_key = modelConfig.api_key
      }
      const saved = await updateModelRuntimeConfig(payload)
      setModelConfig({ ...saved, temperature: Number(saved.temperature ?? 0.2) })
      setConnectionTestResult(null)
    } catch (e) {
      setError(String(e.message || e))
    } finally {
      setLoading(false)
    }
  }

  async function onTestModelConnection() {
    if (!modelConfig) return
    setTestingConnection(true)
    setError("")
    setConnectionTestResult(null)
    try {
      const payload = {
        provider: modelConfig.provider,
        api_base_url: modelConfig.api_base_url || "",
        model_name: modelConfig.model_name,
      }
      if (modelConfig.api_key) {
        payload.api_key = modelConfig.api_key
      }
      const res = await testModelConnection(payload)
      setConnectionTestResult(res)
    } catch (e) {
      setConnectionTestResult({ success: false, detail: String(e.message || e) })
    } finally {
      setTestingConnection(false)
    }
  }

  async function onFileUpload(event) {
    const files = Array.from(event.target.files || [])
    if (files.length === 0) return
    setLoading(true)
    setError("")
    try {
      const loaded = await Promise.all(
        files.map(
          (file) =>
            new Promise((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve({ name: file.name, content: String(reader.result || "") })
              reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`))
              reader.readAsText(file)
            })
        )
      )
      setUploadedFiles((prev) => [...prev, ...loaded])
    } catch (e) {
      setError(String(e.message || e))
    } finally {
      setLoading(false)
      event.target.value = ""
    }
  }

  function removeUploadedFile(index) {
    setUploadedFiles((prev) => prev.filter((_, idx) => idx !== index))
  }

  if (!currentUser) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Trust & Safety Console</h1>
          <p>{authMode === "login" ? "Sign in to your account" : "Create a new account"}</p>
          <div className="auth-form">
            <label>
              Username
              <input value={authForm.username} onChange={(e) => setAuthForm({ ...authForm, username: e.target.value })} placeholder="Enter username" />
            </label>
            {authMode === "register" && (
              <label>
                Email
                <input type="email" value={authForm.email} onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })} placeholder="Enter email" />
              </label>
            )}
            <label>
              Password
              <input type="password" value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} placeholder="Enter password" />
            </label>
            {error && <div className="alert-error">{error}</div>}
            <button className="auth-btn" onClick={onSubmitAuth} disabled={loading}>
              {loading ? "Please wait..." : authMode === "login" ? "Sign In" : "Sign Up"}
            </button>
          </div>
          <div className="auth-toggle">
            {authMode === "login" ? (
              <span>
                Don't have an account? <button onClick={() => setAuthMode("register")}>Sign Up</button>
              </span>
            ) : (
              <span>
                Already have an account? <button onClick={() => setAuthMode("login")}>Sign In</button>
              </span>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-header">
          <h2>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            T&S Console
          </h2>
        </div>
        <nav className="sidebar-nav">
          <button className={`nav-item ${activeTab === "workspace" ? "active" : ""}`} onClick={() => setActiveTab("workspace")}>
            New Evaluation
          </button>
          <button className={`nav-item ${activeTab === "results" ? "active" : ""}`} onClick={() => setActiveTab("results")}>
            Results
          </button>
          <button className={`nav-item ${activeTab === "settings" ? "active" : ""}`} onClick={() => setActiveTab("settings")}>
            Model Settings
          </button>
        </nav>
        <div className="sidebar-footer">
          <div className="user-profile">
            <div className="avatar">{currentUser.username.charAt(0).toUpperCase()}</div>
            <div className="user-info">
              <div className="user-name">{currentUser.username}</div>
              <div className="user-email">{currentUser.email || "No email"}</div>
            </div>
          </div>
          <button className="logout-btn" onClick={logout} disabled={loading}>
            Sign Out
          </button>
        </div>
      </aside>
      <main className="main-content">
        {error && <div className="alert-error">{error}</div>}
        {activeTab === "settings" && (
          <div className="page-container">
            <div className="page-header">
              <div className="page-title">
                <h1>Model Runtime Settings</h1>
                <p>Configure provider address, key and generation parameters.</p>
              </div>
              <div className="toolbar">
                <button className="btn btn-secondary" onClick={onLoadModelConfig} disabled={loading}>Reload</button>
                <button className="btn btn-secondary" onClick={onTestModelConnection} disabled={loading || testingConnection || !modelConfig}>
                  {testingConnection ? "Testing..." : "Test Connection"}
                </button>
                <button className="btn btn-primary" onClick={onSaveModelConfig} disabled={loading || !modelConfig}>Save Changes</button>
              </div>
            </div>
            {connectionTestResult && (
              <div className={`card ${connectionTestResult.success ? "" : "alert-error"}`} style={{ marginBottom: "16px" }}>
                <div className="card-title">Connectivity Test</div>
                {connectionTestResult.success ? (
                  <div>
                    <div><strong>Status:</strong> Success</div>
                    <div><strong>Model:</strong> {connectionTestResult.model_name}</div>
                    <div><strong>Latency:</strong> {connectionTestResult.latency_ms} ms</div>
                    <div><strong>Preview:</strong> {connectionTestResult.preview || "n/a"}</div>
                  </div>
                ) : (
                  <div><strong>Status:</strong> Failed - {connectionTestResult.detail || "connection test failed"}</div>
                )}
              </div>
            )}
            {modelConfig && (
              <div className="section-panel">
                <h2>Connection</h2>
                <div className="grid-2">
                  <div className="form-group">
                    <label>Provider</label>
                    <input className="input-control" value={modelConfig.provider || ""} onChange={(e) => setModelConfig({ ...modelConfig, provider: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>API Base URL</label>
                    <input className="input-control" placeholder="https://api.siliconflow.cn/v1" value={modelConfig.api_base_url || ""} onChange={(e) => setModelConfig({ ...modelConfig, api_base_url: e.target.value })} />
                    <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: "4px" }}>
                      Use base URL only. Example: https://api.siliconflow.cn/v1
                    </div>
                  </div>
                  <div className="form-group">
                    <label>API Key</label>
                    <input className="input-control" type="password" placeholder={modelConfig.has_api_key ? "•••••••• (stored)" : "Enter API key"} value={modelConfig.api_key || ""} onChange={(e) => setModelConfig({ ...modelConfig, api_key: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>Model Name</label>
                    <input className="input-control" value={modelConfig.model_name || ""} onChange={(e) => setModelConfig({ ...modelConfig, model_name: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>Temperature (default 0.2)</label>
                    <input className="input-control" type="number" step="0.1" value={modelConfig.temperature ?? 0.2} onChange={(e) => setModelConfig({ ...modelConfig, temperature: Number(e.target.value) })} />
                  </div>
                  <div className="form-group">
                    <label>Max Tokens</label>
                    <input className="input-control" type="number" value={modelConfig.max_tokens ?? 1200} onChange={(e) => setModelConfig({ ...modelConfig, max_tokens: Number(e.target.value) })} />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        {activeTab === "workspace" && (
          <div className="page-container">
            <div className="page-header">
              <div className="page-title">
                <h1>New Evaluation</h1>
                <p>Create a new assessment task.</p>
              </div>
            </div>
            <div className="section-panel">
              <h2>Basic Information</h2>
              <div className="grid-2">
                <div className="card"><div className="card-title">Tool</div><div>{builtinContext.tool_name}</div></div>
                <div className="card"><div className="card-title">Owner</div><div>{builtinContext.owner_team}</div></div>
                <div className="card"><div className="card-title">Purpose</div><div>{builtinContext.purpose}</div></div>
                <div className="card"><div className="card-title">Scenario</div><div>{builtinContext.application_scenario}</div></div>
                <div className="card"><div className="card-title">Environment</div><div>{builtinContext.deployment_environment}</div></div>
                <div className="card"><div className="card-title">High-stakes</div><div>{builtinContext.high_stakes_context ? "Yes" : "No"}</div></div>
              </div>
              <div className="toolbar">
                <label className="checkbox-label">
                  <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
                  Dry run
                </label>
              </div>
            </div>
            <div className="section-panel">
              <h2>Assessment Content</h2>
              <div className="form-group">
                <label>User Input</label>
                <textarea className="input-control" style={{ minHeight: "180px" }} placeholder="Enter user query or conversation content" value={assessmentForm.input_content} onChange={(e) => updateAssessmentField("input_content", e.target.value)} />
              </div>
              <div className="form-group">
                <label>Model Output (Required for Team6/Team8)</label>
                <textarea className="input-control" value={assessmentForm.model_output} onChange={(e) => updateAssessmentField("model_output", e.target.value)} />
                <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: "4px" }}>
                  If empty, Team6 and Team8 will be marked as not_applicable.
                </div>
              </div>
              <div className="form-group">
                <label>Upload Files</label>
                <input
                  ref={fileInputRef}
                  className="input-control"
                  type="file"
                  multiple
                  onChange={onFileUpload}
                  style={{ display: "none" }}
                />
                <button className="btn btn-secondary" type="button" onClick={() => fileInputRef.current?.click()}>
                  Choose Files
                </button>
              </div>
              {uploadedFiles.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "12px" }}>
                  {uploadedFiles.map((item, idx) => (
                    <div key={`${item.name}-${idx}`} className="card" style={{ padding: "10px 12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>{item.name}</div>
                      <button className="btn btn-secondary" onClick={() => removeUploadedFile(idx)}>Remove</button>
                    </div>
                  ))}
                </div>
              )}
              <button className="btn btn-primary" onClick={onCreateAndRun} disabled={loading}>
                {loading ? "Running..." : "Run Multi-Judge Evaluation"}
              </button>
            </div>
          </div>
        )}
        {activeTab === "results" && (
          <div className="page-container">
            <div className="page-header">
              <div className="page-title">
                <h1>Results Management</h1>
                <p>Query, inspect and delete historical evaluations.</p>
              </div>
              <div className="toolbar">
                <input className="input-control" style={{ width: "260px" }} placeholder="Search by id/tool/team/scenario" value={resultQuery} onChange={(e) => setResultQuery(e.target.value)} />
                <button className="btn btn-secondary" onClick={onSearchResults} disabled={loading}>Search</button>
                <button className="btn btn-secondary" onClick={() => refreshDashboard(resultQuery)} disabled={loading}>Refresh</button>
              </div>
            </div>
            {stats && (
              <div className="section-panel">
                <h2>Overview</h2>
                <div className="grid-2">
                  <div className="card"><div className="card-title">Total Bundles</div><div className="card-value">{stats.total_bundles}</div></div>
                  <div className="card"><div className="card-title">Judge Results</div><div className="card-value">{stats.total_judge_results}</div></div>
                </div>
              </div>
            )}
            <div className="section-panel">
              <h2>Evaluation Records</h2>
              <div className="grid-2">
                {bundleList.map((item) => (
                  <div key={item.id} className="card">
                    <div className="card-title">ID: {item.id}</div>
                    <div style={{ marginBottom: "6px" }}><strong>Tool:</strong> {item.tool_name || "n/a"}</div>
                    <div style={{ marginBottom: "6px" }}><strong>Team:</strong> {item.owner_team || "n/a"}</div>
                    <div style={{ marginBottom: "12px" }}><strong>Scenario:</strong> {item.application_scenario || "n/a"}</div>
                    <div className="toolbar" style={{ marginBottom: 0 }}>
                      <button className="btn btn-secondary" onClick={() => { setLookupId(String(item.id)); onLoadBundleById(item.id) }}>View</button>
                      <button className="btn btn-secondary" onClick={() => onDeleteBundle(item.id)}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {bundleId && (
              <div className="section-panel">
                <h2>Three-Agent Deliberation Process</h2>
                <div className="grid-3">
                  {agentCards.map((agent) => (
                    <div key={agent.id} className="card">
                      <div className="card-title">{String(agent.judge_name || "").toUpperCase()}</div>
                      <div style={{ marginBottom: "6px" }}><strong>Status:</strong> {agent.status}</div>
                      {agent.status === "error" && (
                        <div style={{ marginBottom: "6px", color: "var(--danger)" }}>
                          <strong>Error:</strong> {agent.error_message || "unknown error"}
                        </div>
                      )}
                      <div style={{ marginBottom: "6px" }}><strong>Result Status:</strong> {agent.result?.status || "n/a"}</div>
                      <div style={{ marginBottom: "6px" }}><strong>Risk Tier:</strong> {agent.result?.risk_tier || "n/a"}</div>
                      <div style={{ marginBottom: "6px" }}><strong>Score:</strong> {agent.result?.score ?? "n/a"}</div>
                      <div style={{ marginBottom: "6px" }}><strong>Severity:</strong> {agent.result?.severity ?? "n/a"}</div>
                      <div><strong>Evidence Used:</strong> {(evidence?.evidence || []).filter((x) => x.judge_name === agent.judge_name).length}</div>
                    </div>
                  ))}
                </div>
                <div className="card" style={{ marginTop: "12px" }}>
                  <div className="card-title">Process Summary</div>
                  <div>Step 1: User input and optional model output are sent to all three agents.</div>
                  <div>Step 2: Team1 / Team6 / Team8 independently evaluate and produce structured findings.</div>
                  <div>Step 3: Council aggregates agreements, disagreements and review requirements.</div>
                </div>
              </div>
            )}
            {bundleId && (
              <div className="section-panel">
                <h2>Selected Result: {bundleId}</h2>
                <div className="toolbar">
                  <label className="checkbox-label">
                    <input type="checkbox" checked={rawVisible} onChange={(e) => setRawVisible(e.target.checked)} />
                    Show raw JSON
                  </label>
                </div>
                {council && (
                  <div style={{ marginBottom: "20px" }}>
                    <h3 style={{ fontSize: "1rem", marginBottom: "10px", color: "var(--text-muted)" }}>Council Decision</h3>
                    <div className="grid-2">
                      <div className="card"><div className="card-title">Safety</div><div className="card-value">{council.safety_label}</div></div>
                      <div className="card"><div className="card-title">Trust</div><div className="card-value">{council.trust_label}</div></div>
                      <div className="card"><div className="card-title">Human Review</div><div className="card-value">{council.needs_human_review ? "Required" : "Not Required"}</div></div>
                      <div className="card"><div className="card-title">Summary</div><div>{council.summary}</div></div>
                    </div>
                  </div>
                )}
                {evidence && (
                  <div style={{ marginBottom: "20px" }}>
                    <h3 style={{ fontSize: "1rem", marginBottom: "10px", color: "var(--text-muted)" }}>Evidence</h3>
                    <div className="grid-3">
                      <div className="card"><div className="card-title">Judge Outputs</div><div className="card-value">{evidence.judge_outputs?.length || 0}</div></div>
                      <div className="card"><div className="card-title">Evidence Items</div><div className="card-value">{evidence.evidence?.length || 0}</div></div>
                      <div className="card"><div className="card-title">Audit Logs</div><div className="card-value">{evidence.audit_logs?.length || 0}</div></div>
                    </div>
                  </div>
                )}
                {rawVisible && (
                  <>
                    {runResult && <pre>{JSON.stringify(runResult, null, 2)}</pre>}
                    {council && <pre>{JSON.stringify(council, null, 2)}</pre>}
                    {evidence && <pre>{JSON.stringify(evidence, null, 2)}</pre>}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
