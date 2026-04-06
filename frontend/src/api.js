const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1"

function getAccessToken() {
  return localStorage.getItem("access_token") || ""
}

function getRefreshToken() {
  return localStorage.getItem("refresh_token") || ""
}

function clearSession() {
  localStorage.removeItem("access_token")
  localStorage.removeItem("refresh_token")
}

async function parseResponse(res) {
  const text = await res.text()
  if (!text) {
    return {}
  }
  try {
    return JSON.parse(text)
  } catch {
    return { detail: text }
  }
}

async function refreshAccessToken() {
  const refresh = getRefreshToken()
  if (!refresh) {
    return false
  }
  const res = await fetch(`${BASE_URL}/auth/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh }),
  })
  if (!res.ok) {
    clearSession()
    return false
  }
  const data = await parseResponse(res)
  if (!data.access) {
    clearSession()
    return false
  }
  localStorage.setItem("access_token", data.access)
  return true
}

async function request(path, options = {}, retry = true) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  }
  const token = getAccessToken()
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers })
  if (!res.ok) {
    const errorBody = await parseResponse(res)
    if (
      retry &&
      res.status === 401 &&
      errorBody &&
      (errorBody.code === "token_not_valid" || errorBody.detail === "Given token not valid for any token type")
    ) {
      const refreshed = await refreshAccessToken()
      if (refreshed) {
        return request(path, options, false)
      }
    }
    const detail = errorBody && typeof errorBody === "object" ? errorBody.detail || "" : String(errorBody || "")
    if (detail && detail.toLowerCase().includes("<!doctype html")) {
      throw new Error("Backend returned HTML error page. Please check backend logs and database migrations.")
    }
    if (errorBody && typeof errorBody === "object" && errorBody.raw_error) {
      throw new Error(`${errorBody.detail || "request failed"} (${errorBody.raw_error})`)
    }
    throw new Error(typeof errorBody === "string" ? errorBody : JSON.stringify(errorBody))
  }
  return parseResponse(res)
}

export async function registerUser(payload) {
  return request("/auth/register/", {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export async function loginUser(payload) {
  return request("/auth/login/", {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export async function getMe() {
  return request("/auth/me/")
}

export async function createBundle(payload) {
  return request("/bundles/", {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export async function listBundles(query = "") {
  const encoded = encodeURIComponent(query || "")
  return request(`/bundles/${encoded ? `?q=${encoded}` : ""}`)
}

export async function getBundle(bundleId) {
  return request(`/bundles/${bundleId}/`)
}

export async function runBundle(bundleId, dryRun = true) {
  return request(`/bundles/${bundleId}/run/`, {
    method: "POST",
    body: JSON.stringify({ dry_run: dryRun }),
  })
}

export async function getJudges(bundleId) {
  return request(`/bundles/${bundleId}/judges/`)
}

export async function getCouncil(bundleId) {
  return request(`/bundles/${bundleId}/council/`)
}

export async function getEvidencePackage(bundleId) {
  return request(`/bundles/${bundleId}/evidence-package/`)
}

export async function getStats() {
  return request("/dashboard/stats/")
}

export async function getModelRuntimeConfig() {
  return request("/settings/model/")
}

export async function updateModelRuntimeConfig(payload) {
  return request("/settings/model/", {
    method: "PUT",
    body: JSON.stringify(payload),
  })
}

export async function testModelConnection(payload) {
  return request("/settings/model/test/", {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export async function deleteBundle(bundleId) {
  return request(`/bundles/${bundleId}/`, {
    method: "DELETE",
  })
}
