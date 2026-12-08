#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ENV_PATH = path.resolve(__dirname, "../pwa/.env.local");
// 2026-12-04 まさ指示「つくよみにまとめて」: えいみが送るSlackは、つくよみBOT(U0A663YPJNQ)から出す。
// 送る前に送信用BOTを auth.test で確かめ、つくよみBOTでなければ送らない。
// ファイル名は既存の参照(AGENTS.common.md、定期タスク)を壊さないため変えない。
const EIMI_POST_FUNCTION = "slackNotifyPostToChannelTsukuyomi_";
const IDENTITY_FUNCTION = "slackNotifyTsukuyomiIdentity_";
const EXPECTED_BOT_USER_ID = "U0A663YPJNQ";

function usage() {
  console.error([
    "Usage:",
    "  send-eimi-slack.mjs --channel <C...|U...> --text <message>",
    "  send-eimi-slack.mjs --channel <C...|U...> --file <message.txt>",
    "  printf '%s\\n' 'message' | send-eimi-slack.mjs --channel <C...|U...> --stdin",
    "  send-eimi-slack.mjs --check   (送らずに、送り主がつくよみBOTかだけ確かめる)",
    "",
    "Examples:",
    "  scripts/send-eimi-slack.mjs --channel C04QB6F7YPN --text 'つくよみBOTからのテスト'",
    "  scripts/send-eimi-slack.mjs --channel C0B3KB8L7B5 --file /tmp/kute-message.txt",
  ].join("\n"));
}

function getArg(name) {
  const idx = process.argv.indexOf(name);
  if (idx < 0) return "";
  return String(process.argv[idx + 1] || "");
}

function hasArg(name) {
  return process.argv.includes(name);
}

function parseEnvFile(envPath) {
  const env = {};
  const text = fs.readFileSync(envPath, "utf8");
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[m[1]] = value;
  }
  return env;
}

async function readStdin() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data;
}

async function main() {
  if (hasArg("--help") || hasArg("-h")) {
    usage();
    return;
  }

  const envPath = getArg("--env") || DEFAULT_ENV_PATH;
  const channelId = getArg("--channel").trim();
  const textArg = getArg("--text");
  const fileArg = getArg("--file");
  const blocksArg = getArg("--blocks-json");

  const checkOnly = hasArg("--check");
  if (!channelId && !checkOnly) {
    usage();
    throw new Error("--channel is required");
  }

  let message = "";
  if (textArg) {
    message = textArg;
  } else if (fileArg) {
    message = fs.readFileSync(fileArg, "utf8");
  } else if (!checkOnly && (hasArg("--stdin") || !process.stdin.isTTY)) {
    message = await readStdin();
  }

  message = String(message || "").trim();
  if (!message && !checkOnly) {
    usage();
    throw new Error("message is empty");
  }

  let blocks;
  if (blocksArg) {
    blocks = JSON.parse(blocksArg);
    if (!Array.isArray(blocks)) throw new Error("--blocks-json must be a JSON array");
  }

  const env = parseEnvFile(envPath);
  const gasUrl = env.NEXT_PUBLIC_GAS_WEBAPP_URL;
  // GASが受け付けるのは、本番のAMD OSと同じ CRON_SECRET。公開用の NEXT_PUBLIC_GAS_API_KEY は
  // 2026-12-08 の確認で invalid key になったため、最後の予備に回す。
  const authKey = env.PWA_API_KEY || env.CRON_SECRET || env.NEXT_PUBLIC_GAS_API_KEY;

  if (!gasUrl) throw new Error(`NEXT_PUBLIC_GAS_WEBAPP_URL is missing in ${envPath}`);
  if (!authKey) throw new Error(`GAS auth key is missing in ${envPath}`);

  const endpoint = `${gasUrl}?mode=pwaApi&key=${encodeURIComponent(authKey)}&action=runFunc`;

  const identityRes = await fetch(`${endpoint}&fn=${IDENTITY_FUNCTION}`);
  const identityRaw = await identityRes.text();
  let identity = null;
  try {
    identity = JSON.parse(identityRaw)?.data?.result ?? null;
  } catch {
    throw new Error(`GAS returned non-JSON response for the sender check: ${identityRaw.slice(0, 300)}`);
  }
  if (!identity || identity.ok !== true || identity.user_id !== EXPECTED_BOT_USER_ID) {
    throw new Error(`Sender check failed: expected the つくよみ bot ${EXPECTED_BOT_USER_ID}, got ${JSON.stringify(identity).slice(0, 300)}. No post made.`);
  }
  if (checkOnly) {
    console.log(JSON.stringify({ ok: true, posted: false, sender: "tsukuyomi_bot", bot_user_id: identity.user_id }));
    return;
  }

  const body = JSON.stringify({
    fn: EIMI_POST_FUNCTION,
    args: [channelId, { text: message, blocks }],
  });

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  const raw = await res.text();

  let obj = null;
  try {
    obj = JSON.parse(raw);
  } catch {
    throw new Error(`GAS returned non-JSON response: ${raw.slice(0, 300)}`);
  }

  const result = obj && obj.data && obj.data.result ? obj.data.result : null;
  if (!obj.ok || !result || result.ok !== true) {
    throw new Error(`Slack post failed: ${JSON.stringify(obj).slice(0, 1000)}`);
  }

  console.log(JSON.stringify({
    ok: true,
    sender: "tsukuyomi_bot",
    bot_user_id: identity.user_id,
    channel: result.channel || channelId,
    ts: result.ts || "",
  }));
}

main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exitCode = 1;
});
