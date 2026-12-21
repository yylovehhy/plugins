import { test, expect } from "bun:test"
import { A2UI_CATALOG_URLS, encodeCreateTask, enterpriseChat, enterpriseUpload, fields, FrameParser, mergeThought, normalizeEffort, parseStream, safeFileName, sapisidHash, serverAborted, toolMark, webChannelError } from "./enterprise-http.mjs"

process.env.GEMINI_WEB_ENTERPRISE_MIN_GAP_MS = "0"
process.env.GEMINI_WEB_ENTERPRISE_RETRY_BACKOFF_MS = "0,0"

const ACCOUNT = "someone@workspace.example"
const AGENT = "projects/123456789012/locations/global/agents/i8ljmy4a-213537258180976902504"
const COOKIES = { SAPISID: "sapisid", "__Secure-1PAPISID": "p1", "__Secure-3PAPISID": "p3", "__Secure-1PSID": "psid" }

// Real payloads captured from CreateTaskBidiStream while the page answered (haiku run, and 2+2 run).
const H6 = "GnhiCENBRVlCVEFCUAQKLmIsEiNSIRofV3JpdGluZyBhIGhhaWt1IGFib3V0IGF1dHVtbi4uLgoFbW9kZWxqC0gAOABYAIABADAAWI3jh/e54JgDQiRkNWQ2OWE5Ni1jZGI1LTRmZjQtODM3Yy03ZGFiYjFkMDk4M2E="
const H7 = "Gr4CYghDQUVZQnpBQlAFCoACGv0BEvoBUvcBGvQBKipEcmFmdGluZyBhbiBhdXR1bW4gaGFpa3UqKgoKSSBhbSBwcmVwYXJpbmcgYSBjb25jaXNlLCBldm9jYXRpdmUgdGhyZWUtbGluZSBwb2VtIGNlbGVicmF0aW5nIGF1dHVtbiwgY2FyZWZ1bGx5IGJhbGFuY2luZyB0aGUgdHJhZGl0aW9uYWwgc3lsbGFibGUgc3RydWN0dXJlIHRvIGNhcHR1cmUgdGhlIHNlYXNvbidzIGNyaXNwIGFlc3RoZXRpYyBhbmQgZmFsbGluZyBsZWF2ZXMgYmVmb3JlIGZpbmFsaXppbmcgdGhlIHZlcnNlLljtya35ueCYA0IkZDVkNjlhOTYtY2RiNS00ZmY0LTgzN2MtN2RhYmIxZDA5ODNh"
const H8 = "GroBYghDQUVZQ2pBQlAGCmtiaRJgUl4aXEdvbGQgbGVhdmVzIGRyaWZ0IHRvIGVhcnRoLApDb29sIHdpbmQgd2hpc3BlcnMgdGhyb3VnaCB0aGUgcGluZXMsCkNyaXNwIGFpciBncmVldHMgdGhlIGR1c2suCgVtb2RlbGoQSAA43ZACWBeAAbMCMKeTAlj2w7f5ueCYA0IkZDVkNjlhOTYtY2RiNS00ZmY0LTgzN2MtN2RhYmIxZDA5ODNh"
const H9 = "GhliCENBRVlEVEFCUAcSAggBWPOm3Pm54JgD"
const T6 = "GlxiCENBRVlCakFCUAQKEGIOEgVSAxoBNAoFbW9kZWxqDUgAONkVWAGAAQAw2hVYn+D91LngmANCJDUzMmJjN2ZlLTBkNGEtNDMxMC1iMjc0LWFiYmIzOGFiZWM5OA=="
const T7 = "GhliCENBRVlDVEFCUAUSAggBWOjrktW54JgD"
const TASKN = "OoQBYWdlbnRzLmdsb2JhbC5vcmctMDUzMTA0NTk3MDU0LnN5c3RlbS5pZC5nb29nL3Jlc291cmNlcy9haXBsYXRmb3JtL3Byb2plY3RzLzEyMzQ1Njc4OTAxMi9sb2NhdGlvbnMvZ2xvYmFsL2FnZW50cy81MDM5NjEwNTg4MDM4MzY3MTc1CpgBEi50YXNrLWJpZGktMDAwMDAwMDAtMDAwMC00MDAwLTgwMDAtMDAwMDAwMDAwMDAxCmZwcm9qZWN0cy8xMjM0NTY3ODkwMTIvbG9jYXRpb25zL2dsb2JhbC9hZ2VudHMvaThsam15NGEtMjEzNTM3MjU4MTgwOTc2OTAyNTA0L3Rhc2tzLzY5MDQ3NDUzNjE1OTIxODUyODc="

const frame = (item) => { const json = JSON.stringify([item]); return json.length + "\n" + json }

test("encodeCreateTask carries prompt, agent, model, effort, timezone and labels", () => {
  const buf = Buffer.from(encodeCreateTask(AGENT, "What is 2+2?", { modelId: "gemini-4-neon", effort: "high", timezone: "Asia/Shanghai" }))
  const strings = []
  const walk = (b) => { for (const f of fields(b)) { if (f.w === 2) { const s = Buffer.from(f.b).toString("utf8"); if (/^[\x20-\x7e]+$/.test(s)) strings.push(s); else try { walk(f.b) } catch {} } } }
  walk(buf)
  expect(strings).toContain("What is 2+2?")
  expect(strings).toContain("publishers/google/models/gemini-4-neon")
  expect(strings).toContain("high")
  expect(strings).toContain("Asia/Shanghai")
  expect(strings).toContain("connector_consent_banner")
  expect(strings.filter((s) => s.startsWith("u_i8ljmy4a-213537258180976902504_")).length).toBeGreaterThan(0)
  expect(strings).toContain(AGENT)
  // no model config for Auto
  const auto = Buffer.from(encodeCreateTask(AGENT, "hi", { modelId: null, effort: "high", timezone: "UTC" }))
  expect(auto.includes(Buffer.from("publishers/google/models/"))).toBe(false)
})

test("encodeCreateTask carries the workspace environment (skills, tools) and the a2ui catalog", () => {
  const scope = { sources: [{ type: "SKILL_REGISTRY", source: "projects/system/locations/global/skills/x", target: "./skills" }], toolNames: ["projects/p/locations/global/mcpServers/a"] }
  const buf = Buffer.from(encodeCreateTask(AGENT, "hi", { scope }))
  const strings = []
  const walk = (b) => { for (const f of fields(b)) { if (f.w === 2) { const s = Buffer.from(f.b).toString("utf8"); if (/^[\x20-\x7e]+$/.test(s)) strings.push(s); else try { walk(f.b) } catch {} } } }
  walk(buf)
  expect(strings).toContain("projects/system/locations/global/skills/x")
  expect(strings).toContain("./skills")
  expect(strings).toContain("projects/p/locations/global/mcpServers/a")
  for (const u of A2UI_CATALOG_URLS) expect(strings).toContain(u)
  const f1 = fields(buf).find((f) => f.f === 1)
  const cfg = fields(fields(f1.b).find((f) => f.f === 3).b).find((f) => f.f === 5)
  expect(fields(cfg.b).some((f) => f.f === 2)).toBe(true)
  expect(fields(cfg.b).some((f) => f.f === 7)).toBe(true)
  // without a scope there is no environment block
  const plain = Buffer.from(encodeCreateTask(AGENT, "hi"))
  const p1 = fields(plain).find((f) => f.f === 1)
  const pcfg = fields(fields(p1.b).find((f) => f.f === 3).b).find((f) => f.f === 5)
  expect(fields(pcfg.b).some((f) => f.f === 2)).toBe(false)
})

const AGENT_VIEWS_ONE = { agentViews: [{ name: "projects/123456789012/locations/global/collections/default_collection/engines/global-gemini-enterprise/assistants/default_assistant/agents/i8ljmy4a-213537258180976902504" }] }

function streamStub(polls) {
  const enc = new TextEncoder()
  const calls = []
  let get = 0
  const fetchImpl = async (url, init = {}) => {
    const u = String(url)
    calls.push({ url: u, init })
    if (u.includes("listAvailableAgentViews")) return Response.json(AGENT_VIEWS_ONE)
    if (init.method === "POST" && init.body === "count=0") return new Response(frame([0, ["c", "SID123", "", 8, 15, 30000]]), { headers: { "x-http-session-id": "GSES1" } })
    if (init.method === "POST" && String(init.body).includes("req0___data__")) return new Response("[0,0,7]")
    if (init.method === "POST" && u.includes("TYPE=terminate")) return new Response("")
    if (init.method === "PATCH") return new Response("{}")
    if (init.method === "GET" && u.includes("RID=rpc")) {
      const text = polls[Math.min(get++, polls.length - 1)]
      const bytes = enc.encode(text)
      return new Response(new ReadableStream({ start(c) { c.enqueue(bytes); c.close() } }))
    }
    throw new Error("unexpected fetch " + u)
  }
  fetchImpl.gets = () => get
  return { fetchImpl, calls }
}

test("an attachment is uploaded resumably and named in the chat prompt", async () => {
  const enc = new TextEncoder()
  const calls = []
  let polls = 0
  const hostTask = "projects/123456789012/locations/global/agents/i8ljmy4a-213537258180976902504/tasks/6904745361592185287"
  const fetchImpl = async (url, init = {}) => {
    const u = String(url)
    calls.push({ url: u, init })
    if (u.includes("listAvailableAgentViews")) return Response.json(AGENT_VIEWS_ONE)
    if (u.includes(":upload") && init.method === "POST") return new Response("{}", { headers: { "x-goog-upload-url": "https://upload.example/session?upload_id=abc&upload_protocol=resumable" } })
    if (u.startsWith("https://upload.example/session")) return new Response("")
    if (init.method === "POST" && init.body === "count=0") return new Response(frame([0, ["c", "SID123", "", 8, 15, 30000]]), { headers: { "x-http-session-id": "GSES1" } })
    if (init.method === "POST" && String(init.body).includes("req0___data__")) return new Response("[0,0,7]")
    if (init.method === "POST" && u.includes("TYPE=terminate")) return new Response("")
    if (init.method === "PATCH") return new Response("{}")
    if (init.method === "GET" && u.includes("RID=rpc")) {
      polls += 1
      const text = polls === 1 ? frame([1, [TASKN]]) : frame([1, [T6]]) + frame([2, [T7]])
      const bytes = enc.encode(text)
      return new Response(new ReadableStream({ start(c) { c.enqueue(bytes); c.close() } }))
    }
    throw new Error("unexpected fetch " + u)
  }
  const file = { name: "red.png", mime: "image/png", bytes: Buffer.from("89504e470d0a1a0a", "hex") }
  const r = await enterpriseChat("What colour is this image?", { cookies: COOKIES, project: "123456789012", fetchImpl, scope: null, files: [file] })
  expect(r.text).toBe("4")
  const start = calls.find((c) => c.url.includes(":upload") && c.init.method === "POST")
  expect(start.url).toContain(hostTask + ":upload")
  expect(start.init.headers["x-goog-upload-protocol"]).toBe("resumable")
  expect(start.init.headers["x-goog-upload-command"]).toBe("start")
  expect(start.init.headers["x-goog-upload-header-content-type"]).toBe("image/png")
  expect(JSON.parse(start.init.body)).toEqual({ path: "/workspace/userdata/red.png" })
  const put = calls.find((c) => c.init.method === "PUT")
  expect(put.url).toContain("upload_id=abc")
  expect(put.init.headers["x-goog-upload-command"]).toBe("upload, finalize")
  expect(Buffer.from(put.init.body).toString("hex")).toBe("89504e470d0a1a0a")
  const create = calls.filter((c) => String(c.init.body).includes("req0___data__")).pop()
  const proto = Buffer.from(new URLSearchParams(create.init.body).get("req0___data__"), "base64")
  expect(proto.toString("latin1")).toContain("[Task file: /workspace/userdata/red.png]")
})

test("enterpriseUpload validates the task and file name", async () => {
  expect(safeFileName("../../etc/pa ss wd.png")).toBe("pa_ss_wd.png")
  expect(safeFileName("")).toBe("file")
  await expect(enterpriseUpload({ cookies: COOKIES, taskName: "not-a-task", name: "a.png", bytes: Buffer.from("x") })).rejects.toMatchObject({ code: "gemini_enterprise_upload" })
  await expect(enterpriseUpload({ cookies: COOKIES, taskName: "projects/1/locations/global/agents/a/tasks/2", name: "a.png", bytes: Buffer.alloc(0) })).rejects.toMatchObject({ code: "gemini_enterprise_upload" })
})

test("the workspace environment is read from the account and travels with the request", async () => {
  const { fetchImpl, calls } = streamStub([frame([1, [T6]]) + frame([2, [T7]])])
  const scopeProject = "999888777666"
  const agentName = `projects/${scopeProject}/locations/global/agents/agent-scope`
  const scope = { spec: { scope: { environment: { sources: [{ type: "SKILL_REGISTRY", source: "projects/sys1p-skills-prod/locations/global/skills/x", target: "./skills" }] }, unauthorizedTools: { toolNames: ["run_command"] } } } }
  let proto = null
  const wrapped = async (url, init = {}) => {
    const u = String(url)
    if (u.includes("/tasks?")) return Response.json({ tasks: [{ name: agentName + "/tasks/1" }] })
    if (u.endsWith("/tasks/1")) return Response.json(scope)
    if (u.includes("listAvailableAgentViews")) return Response.json({ agentViews: [{ name: agentName }] })
    const b = String(init.body ?? ""); if (b.includes("req0___data__")) proto = Buffer.from(new URLSearchParams(b).get("req0___data__"), "base64")
    return fetchImpl(url, init)
  }
  const r = await enterpriseChat("hi", { cookies: COOKIES, project: scopeProject, fetchImpl: wrapped })
  expect(r.text).toBe("4")
  expect(proto.toString("latin1")).toContain("skills/x")
  const cfg = fields(fields(fields(proto).find((f) => f.f === 1).b).find((f) => f.f === 3).b).find((f) => f.f === 5)
  expect(fields(cfg.b).some((f) => f.f === 2)).toBe(true)
  expect(fields(cfg.b).some((f) => f.f === 7)).toBe(true)
  expect(proto.toString("latin1")).toContain("run_command")
})

test("a long poll that closes before the task settles is opened again", async () => {
  const { fetchImpl } = streamStub([frame([1, ["noop"]]), frame([1, [T6]]) + frame([2, [T7]])])
  const r = await enterpriseChat("hi", { cookies: COOKIES, project: "123456789012", fetchImpl })
  expect(r.text).toBe("4")
  expect(fetchImpl.gets()).toBe(2)
})

test("a tool request the client cannot run fails with a named error, and streamed text is kept", async () => {
  const toolPayload = Buffer.from("\u0000call_17143427203745304233run_commandpython3", "utf8").toString("base64")
  const { fetchImpl } = streamStub([frame([1, [toolPayload]])])
  let err
  try { await enterpriseChat("hi", { cookies: COOKIES, project: "123456789012", fetchImpl }) } catch (e) { err = e }
  expect(err?.code).toBe("gemini_enterprise_tool")
  expect(err?.message).toContain("run_command")
  const partial = streamStub([frame([1, [T6]]), frame([1, ["stop"]])])
  const r = await enterpriseChat("hi", { cookies: COOKIES, project: "123456789012", fetchImpl: partial.fetchImpl })
  expect(r.text).toBe("4")
  expect(r.partial).toBe(true)
})

test("toolMark names the tool rather than its call id", () => {
  expect(toolMark(Buffer.from("xx call_17143427203745304233 run_command yy").toString("base64"))).toBe("run_command")
  expect(toolMark(Buffer.from("nothing here").toString("base64"))).toBe("")
})

test("effort is normalised: minimal is not sent (the agent aborts on it), unknown levels pass", () => {
  expect(normalizeEffort("minimal")).toBe("low")
  expect(normalizeEffort("HIGH")).toBe("high")
  expect(normalizeEffort("xhigh")).toBe("xhigh")
  expect(normalizeEffort("")).toBe("high")
  expect(normalizeEffort("", "medium")).toBe("medium")
  const strings = []
  const walk = (b) => { for (const f of fields(b)) { if (f.w === 2) { const s = Buffer.from(f.b).toString("utf8"); if (/^[\x20-\x7e]+$/.test(s)) strings.push(s); else try { walk(f.b) } catch {} } } }
  walk(Buffer.from(encodeCreateTask(AGENT, "hi", { modelId: "gemini-4-neon", effort: "minimal" })))
  expect(strings).toContain("low")
  expect(strings).not.toContain("minimal")
})

test("mergeThought extends a thought across steps instead of overwriting it", () => {
  expect(mergeThought("", "A")).toBe("A")
  expect(mergeThought("A", "AB")).toBe("AB")
  expect(mergeThought("AB", "A")).toBe("AB")
  expect(mergeThought("A", "B")).toBe("A\n\nB")
})

test("FrameParser reads length-prefixed WebChannel chunks across arbitrary splits", () => {
  const text = frame([1, ["noop"]]) + frame([2, ["abc"]]) + frame([3, ["def"]])
  const parser = new FrameParser()
  const out = []
  for (let i = 0; i < text.length; i += 7) out.push(...parser.feed(text.slice(i, i + 7)))
  expect(out).toEqual([["noop"], ["abc"], ["def"]])
  expect(parser.pending).toBe(false)
})

test("parseStream reads the answer, thoughts, narration and usage from real task events", () => {
  const a = parseStream(Buffer.from(H8, "base64"))
  expect(a.role).toBe("model")
  expect(a.text).toContain("Gold leaves drift to earth,")
  expect(a.text).toContain("Crisp air greets the dusk.")
  expect(a.isNarration).toBe(false)
  expect(a.usage.total_tokens).toBeGreaterThan(100)
  const th = parseStream(Buffer.from(H7, "base64"))
  expect(th.thought).toContain("Drafting an autumn haiku")
  expect(th.text).toBe("")
  const nar = parseStream(Buffer.from(H6, "base64"))
  expect(nar.text).toContain("Writing a haiku about autumn")
  expect(nar.isNarration).toBe(true) // usage all zero -> narration, not the answer
  const short = parseStream(Buffer.from(T6, "base64"))
  expect(short.text).toBe("4")
  expect(short.role).toBe("model")
  expect(short.isNarration).toBe(false)
  expect(short.usage.total_tokens).toBe(2778)
  expect(parseStream(Buffer.from(T7, "base64")).taskState).toBe(1)
  expect(parseStream(Buffer.from(H9, "base64")).taskState).toBe(1)
})

test("sapisidHash signs the SAPISID cookies the way the page does", () => {
  const h = sapisidHash(COOKIES, "https://enterprise.gemini.google.com", 1700000000000)
  expect(h).toContain("SAPISIDHASH 1700000000_")
  expect(h).toContain("SAPISID1PHASH 1700000000_")
  expect(h).toContain("SAPISID3PHASH 1700000000_")
})

test("enterpriseChat runs handshake -> CreateTask -> stream over HTTP and returns the answer", async () => {
  const calls = []
  const enc = new TextEncoder()
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    const u = String(url)
    if (u.includes("listAvailableAgentViews")) return Response.json({ agentViews: [{ name: "projects/123456789012/locations/global/collections/default_collection/engines/global-gemini-enterprise/assistants/default_assistant/agents/i8ljmy4a-213537258180976902504" }] })
    if (init.method === "POST" && init.body === "count=0") return new Response(frame([0, ["c", "SID123", "", 8, 15, 30000]]), { headers: { "x-http-session-id": "GSES1" } })
    if (init.method === "POST" && String(init.body).includes("req0___data__")) return new Response("[0,0,7]")
    if (init.method === "POST" && u.includes("TYPE=terminate")) return new Response("")
    if (init.method === "PATCH" && u.includes("updateMask=labels.archived")) return new Response("{}")
    if (init.method === "GET" && u.includes("RID=rpc")) {
      const text = frame([1, ["noop"]]) + frame([2, [TASKN]]) + frame([3, [T6]]) + frame([4, [T7]])
      const bytes = enc.encode(text)
      const body = new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 40)); c.enqueue(bytes.slice(40)); c.close() } })
      return new Response(body, { status: 200, headers: { "content-type": "text/plain" } })
    }
    throw new Error("unexpected fetch " + u)
  }
  const updates = []
  const r = await enterpriseChat("What is 2+2? Answer with just the number.", { cookies: COOKIES, project: "123456789012", model: "gemini-4-neon", onUpdate: (u) => updates.push(u), fetchImpl })
  expect(r.text).toBe("4")
  expect(updates.at(-1).text).toBe("4")
  const handshake = calls.find((c) => c.init.body === "count=0")
  expect(handshake.init.headers.authorization).toContain("SAPISIDHASH ")
  expect(handshake.init.headers.cookie).toContain("SAPISID=sapisid")
  expect(handshake.url).toContain("VER=8")
  const forward = calls.find((c) => String(c.init.body || "").includes("req0___data__"))
  expect(forward.url).toContain("SID=SID123")
  expect(forward.url).toContain("gsessionid=GSES1")
  expect(calls.some((c) => c.init.method === "GET" && c.url.includes("RID=rpc"))).toBe(true)
  expect(calls.some((c) => c.url.includes("TYPE=terminate"))).toBe(true)
  const archive = calls.find((c) => c.init.method === "PATCH")
  expect(archive.url).toContain("updateMask=labels.archived")
  expect(archive.url).toContain("tasks/6904745361592185287")
  expect(JSON.parse(archive.init.body)).toEqual({ name: "projects/123456789012/locations/global/agents/i8ljmy4a-213537258180976902504/tasks/6904745361592185287", labels: { archived: "true" } })
})

const AGENT_VIEWS = { agentViews: [{ name: "projects/123456789012/locations/global/collections/default_collection/engines/global-gemini-enterprise/assistants/default_assistant/agents/i8ljmy4a-213537258180976902504" }] }

test("a 401 is surfaced as a signed-out error with signIn so the app can ask to log in again", async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes("listAvailableAgentViews")) return Response.json(AGENT_VIEWS)
    return new Response("no", { status: 401 })
  }
  let err
  try { await enterpriseChat("hi", { cookies: COOKIES, project: "123456789012", fetchImpl }) } catch (e) { err = e }
  expect(err?.signIn).toBe(true)
  expect(err?.status).toBe(401)
  expect(err?.code).toBe("gemini_signed_out")
})

test("a 429 before any output is retried with backoff and the next attempt answers", async () => {
  let fails = 1
  const calls = []
  const enc = new TextEncoder()
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    const u = String(url)
    if (u.includes("listAvailableAgentViews")) return Response.json(AGENT_VIEWS)
    if (init.method === "POST" && init.body === "count=0") {
      if (fails-- > 0) return new Response("rate", { status: 429 })
      return new Response(frame([0, ["c", "SID123", "", 8, 15, 30000]]), { headers: { "x-http-session-id": "GSES1" } })
    }
    if (init.method === "POST" && String(init.body).includes("req0___data__")) return new Response("[0,0,7]")
    if (init.method === "POST" && u.includes("TYPE=terminate")) return new Response("")
    if (init.method === "PATCH") return new Response("{}")
    if (init.method === "GET" && u.includes("RID=rpc")) {
      const bytes = enc.encode(frame([1, ["noop"]]) + frame([2, [T6]]) + frame([3, [T7]]))
      return new Response(new ReadableStream({ start(c) { c.enqueue(bytes); c.close() } }))
    }
    throw new Error("unexpected fetch " + u)
  }
  const r = await enterpriseChat("hi", { cookies: COOKIES, project: "123456789012", fetchImpl })
  expect(r.text).toBe("4")
  expect(calls.filter((c) => c.init.body === "count=0").length).toBe(2)
})

test("a transport error written as the answer is not handed back as one", () => {
  expect(serverAborted("Error: Agent execution terminated due to error.")).toBe(true)
  expect(serverAborted("  Error: Agent execution terminated")).toBe(true)
  expect(serverAborted("The answer is 4")).toBe(false)
  expect(serverAborted("")).toBe(false)
})

test("webChannelError reads a __sm__ error payload and ignores normal frames", () => {
  const w = webChannelError({ __sm__: { status: [[{ error: { code: 429, message: "Too many requests" } }]] } })
  expect(w).toEqual({ code: 429, message: "Too many requests" })
  expect(webChannelError(["noop"])).toBe(null)
  expect(webChannelError({ other: 1 })).toBe(null)
})
