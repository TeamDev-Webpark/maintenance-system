// เพิ่มรหัสทดลองใช้ลง public/trial-keys.json
// ใช้:  node scripts/add-trial-key.mjs email@company.com "ชื่อบริษัท"
// อีเมลเดิมจะได้รหัสใหม่แทนของเก่า รหัสแสดงครั้งเดียว ในไฟล์เก็บแค่ค่าแฮช
import { pbkdf2Sync, randomInt } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [emailArg = "", company] = process.argv.slice(2);
const email = emailArg.trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('ใช้: node scripts/add-trial-key.mjs email@company.com "ชื่อบริษัท"');
  process.exit(1);
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ไม่มี 0/O/1/I
const block = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const code = `FX-${block()}-${block()}`;

// 7 วันทำการ (เวลาไทย) นับจากวันออกรหัส
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const day = new Date(Date.now() + BANGKOK_OFFSET_MS);
for (let counted = 0; counted < 7; ) {
  day.setUTCDate(day.getUTCDate() + 1);
  if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) counted++;
}
const expiresAt = new Date(day.getTime() - BANGKOK_OFFSET_MS).toISOString();

const file = new URL("../public/trial-keys.json", import.meta.url);
const entries = JSON.parse(readFileSync(file, "utf8")).filter((e) => e.email !== email);
const codeHash = pbkdf2Sync(code, `fixflow-trial:${email}`, 200_000, 32, "sha256").toString("hex");
entries.push({ email, company, codeHash, expiresAt });
writeFileSync(file, JSON.stringify(entries, null, 2) + "\n");

console.log(`อีเมล:   ${email}`);
console.log(`รหัส:    ${code}`);
console.log(`หมดอายุ: ${new Date(expiresAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}`);
