# ติดตั้งขึ้น Web Hosting (aaPanel)

> **สถานะ:** เวอร์ชันทดลองใช้ ห้ามใส่ข้อมูลจริงที่สำคัญ
> คู่มือนี้เขียนจากการอ่านโค้ด **ยังไม่เคยลองติดตั้งจริงบน aaPanel หรือ Linux** ชื่อเมนูอาจต่างตามเวอร์ชันของ aaPanel

## ภาพรวม

| ส่วน | อยู่ที่ไหน |
|---|---|
| หน้าเว็บ (ไฟล์จาก `dist`) | `/www/wwwroot/DOMAIN` เสิร์ฟด้วย Nginx |
| API (Node) | `/www/server/maintenance-api` รันด้วย PM2 ที่ `127.0.0.1:8088` |
| ฐานข้อมูล | MySQL ชื่อ `maintenance_trial_dev` มี 4 ตาราง |

ฐานข้อมูลเก็บ **เฉพาะเรื่องรหัสทดลองใช้** ได้แก่ `organizations`, `trial_keys`, `trial_sessions`, `trial_events`
ใบแจ้งซ่อม ผลประเมิน อะไหล่ และข้อมูลอื่นเป็นแบบ Demo เก็บในเบราว์เซอร์ของผู้ใช้

ในคู่มือนี้ให้แทน `DOMAIN` ด้วยโดเมนจริง เช่น `maint.example.com`

## 0. สิ่งที่ต้องเตรียม

- เซิร์ฟเวอร์ Linux ที่ติดตั้ง aaPanel และเข้า Terminal ด้วยสิทธิ์ root ได้
- โดเมนที่ชี้ DNS (A record) มาที่ IP ของเซิร์ฟเวอร์แล้ว
- สิทธิ์ดึงโค้ดจาก `https://github.com/TeamDev-Webpark/maintenance-system` **branch `Camera`** (`main` ยังเป็นของเก่า)
- เครื่องสำหรับ build ที่มี Node 20 ขึ้นไปและ Git (ใช้เครื่อง Windows ได้)
- IP อินเทอร์เน็ตของคนที่จะใช้หน้าหลังบ้าน Superadmin (ค้นคำว่า "what is my ip")

## 1. ติดตั้งโปรแกรมใน aaPanel

ที่เมนู **App Store** ติดตั้ง:

1. **Nginx**
2. **MySQL 8.0 ขึ้นไป** ห้ามใช้ MariaDB หรือ MySQL 5.7 (โครงสร้างตารางใช้ของที่มีเฉพาะ MySQL 8)
3. **Node.js version manager** แล้วติดตั้ง Node 20 ขึ้นไป และตั้งเป็นค่าเริ่มต้นของ command line
4. **PM2** (ถ้าไม่มีใน App Store ให้รัน `npm install -g pm2`)

เช็กใน Terminal:

```bash
node -v      # ต้องเป็น v20 ขึ้นไป
pm2 -v
mysql --version   # ต้องเป็น 8.x และไม่มีคำว่า MariaDB
```

## 2. ดึงโค้ด

บนเซิร์ฟเวอร์ (ใช้สำหรับไฟล์ฐานข้อมูลและ API):

```bash
cd /root
git clone -b Camera https://github.com/TeamDev-Webpark/maintenance-system.git
cd maintenance-system
```

ถ้า repository เป็นแบบ private GitHub จะถามชื่อผู้ใช้และ token
ถ้าดึงบนเซิร์ฟเวอร์ไม่ได้ ให้ดาวน์โหลดจากเครื่องตัวเองแล้วอัปโหลดโฟลเดอร์ `database` และ `server` ไปแทน

## 3. สร้างฐานข้อมูล

สร้างรหัสผ่านฐานข้อมูลก่อน แล้วจดไว้:

```bash
openssl rand -hex 16
```

รหัสผ่าน root ของ MySQL ดูได้ที่เมนู **Databases → Root password** จากนั้นเปิด MySQL:

```bash
mysql -u root -p
```

วางคำสั่งนี้ (เปลี่ยน `DB_PASSWORD` เป็นรหัสที่สร้างไว้):

```sql
CREATE DATABASE maintenance_trial_dev CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'maintenance_app_dev'@'127.0.0.1' IDENTIFIED BY 'DB_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE ON maintenance_trial_dev.* TO 'maintenance_app_dev'@'127.0.0.1';
EXIT;
```

ชื่อฐานข้อมูลและชื่อผู้ใช้ **เปลี่ยนไม่ได้** เพราะกำหนดไว้ในโค้ด API

สร้างตาราง (รัน **ครั้งเดียว** จากโฟลเดอร์โปรเจกต์ ระบบจะถามรหัส root ทุกไฟล์):

```bash
cd /root/maintenance-system
for f in database/migrations/*.sql; do
  echo "== $f"
  mysql -u root -p --default-character-set=utf8mb4 maintenance_trial_dev < "$f" || break
done
```

- ถ้ามี error ให้หยุดและตรวจก่อน อย่ารันซ้ำทั้งชุด
- ต้องได้ 4 ตาราง

## 4. Build หน้าเว็บ

ทำบนเครื่องของคุณ (Windows PowerShell ใช้ได้):

```bash
git clone -b Camera https://github.com/TeamDev-Webpark/maintenance-system.git
cd maintenance-system
npm ci
npm run build
```

ใช้ `npm` เท่านั้น **ห้ามใช้ `bun install`** (`bun.lock` เป็นของเก่า)

จะได้โฟลเดอร์ `dist` ให้บีบ **ของข้างใน** เป็นไฟล์ zip (เปิด zip แล้วต้องเจอ `index.html` ทันที)

## 5. สร้างเว็บไซต์และ SSL

1. เมนู **Website → Add site** ใส่ `DOMAIN` เลือกแบบเว็บ static (PHP version = Static) ไม่ต้องสร้างฐานข้อมูลจากหน้านี้
2. เมนู **Files** เข้า `/www/wwwroot/DOMAIN` ลบไฟล์ตัวอย่างที่ aaPanel สร้างให้ (ไฟล์ `.user.ini` ลบไม่ได้ ปล่อยไว้ได้)
3. อัปโหลด zip จากข้อ 4 แล้วแตกไฟล์ ต้องได้ `/www/wwwroot/DOMAIN/index.html`
4. ที่หน้าตั้งค่าเว็บ แท็บ **SSL** ขอใบรับรอง **Let's Encrypt** แล้วเปิด **Force HTTPS**

ต้องใช้ HTTPS เท่านั้น ถ้าใช้ HTTP จะล็อกอินไม่ได้

## 6. ติดตั้ง API

```bash
mkdir -p /www/server/maintenance-api
cp /root/maintenance-system/server/trial-api/{server.mjs,package.json,package-lock.json} /www/server/maintenance-api/
cd /www/server/maintenance-api
npm ci --omit=dev
```

**ห้ามวางโฟลเดอร์นี้ไว้ใต้ `/www/wwwroot`**

สร้างโทเคนผู้ดูแล:

```bash
openssl rand -hex 32
```

สร้างไฟล์ `/www/server/maintenance-api/ecosystem.config.cjs`:

```js
module.exports = { apps: [{
  name: 'maintenance-api',
  script: 'server.mjs',
  cwd: '/www/server/maintenance-api',
  instances: 1,
  env: {
    MAINTENANCE_DB_PASSWORD: 'DB_PASSWORD',
    MAINTENANCE_TRIAL_ADMIN_TOKEN: 'ผลจาก openssl rand -hex 32',
    MAINTENANCE_SUPERADMIN_PASSWORD: 'รหัส superadmin ใหม่ อย่างน้อย 12 ตัว',
    MAINTENANCE_TRIAL_WEB_ORIGIN: 'https://DOMAIN',
  },
}]};
```

| ตัวแปร | หมายเหตุ |
|---|---|
| `MAINTENANCE_DB_PASSWORD` | รหัสจากข้อ 3 |
| `MAINTENANCE_TRIAL_ADMIN_TOKEN` | อย่างน้อย 32 ตัว **ใช้ล็อกอิน superadmin แทนรหัสผ่านได้ด้วย** ต้องเก็บเป็นความลับ |
| `MAINTENANCE_SUPERADMIN_PASSWORD` | ตั้งใหม่ ห้ามใช้ซ้ำกับเครื่องทดสอบ |
| `MAINTENANCE_TRIAL_WEB_ORIGIN` | ต้องตรงกับที่อยู่ในเบราว์เซอร์ทุกตัวอักษร ไม่มี `/` ต่อท้าย |

เริ่มรัน:

```bash
chmod 600 ecosystem.config.cjs
pm2 start ecosystem.config.cjs
pm2 logs maintenance-api --lines 20   # ต้องเห็น "listening on http://127.0.0.1:8088" (กด Ctrl+C เพื่อออก)
pm2 save
pm2 startup                           # ถ้ามันแสดงคำสั่งต่อ ให้คัดลอกไปรัน
```

ต้องรัน **1 instance** เท่านั้น ห้ามเปิดโหมด cluster

## 7. ต่อ Nginx เข้ากับ API

ที่หน้าตั้งค่าเว็บ แท็บ **Config** วางภายใน `server { }` (ก่อนปีกกาปิดตัวสุดท้าย):

```nginx
# หน้าหลังบ้าน: เข้าได้เฉพาะ IP ที่อนุญาต
location ~ ^/api/(admin|organizations|issue-key) {
    allow ADMIN_IP;
    deny all;
    proxy_pass http://127.0.0.1:8088;
    proxy_set_header Host 127.0.0.1:8088;
}

location /api/ {
    proxy_pass http://127.0.0.1:8088;
    proxy_set_header Host 127.0.0.1:8088;
}
```

แล้วที่แท็บ **URL rewrite** ใส่:

```nginx
location / {
    try_files $uri $uri/ /index.html;
}
```

กดบันทึก ถ้า aaPanel แจ้งว่า config ผิด ให้ตรวจปีกกาและเครื่องหมาย `;`

ข้อควรระวัง:

- `proxy_set_header Host 127.0.0.1:8088;` **ห้ามเปลี่ยน** และอย่าใช้หน้า Reverse Proxy สำเร็จรูปของ aaPanel เพราะจะส่งชื่อโดเมนไปแทน แล้ว API ตอบ 403
- `ADMIN_IP` ใส่ได้หลายบรรทัด (`allow` ละหนึ่ง IP) ถ้าอินเทอร์เน็ตเปลี่ยน IP ต้องมาแก้
- ถ้าใช้ Cloudflare หรือ CDN ข้างหน้า การจำกัด IP จะเห็น IP ของ CDN ต้องตั้ง real IP ก่อน
- เปิดเฉพาะพอร์ต 80 และ 443 สู่ภายนอก **ไม่ต้องเปิด 8088 หรือ 3306**

## 8. ตรวจหลังติดตั้ง

- [ ] เปิด `https://DOMAIN` เห็นหน้าเข้าสู่ระบบ
- [ ] เปิด `https://DOMAIN/admin` ล็อกอินด้วย `superadmin@fixflow.demo` และรหัสจากข้อ 6
- [ ] ออกรหัสทดลองใช้ แล้วคัดลอกทันที (แสดงครั้งเดียว)
- [ ] เปิดเบราว์เซอร์อื่น เข้าด้วยอีเมลและรหัสนั้น
- [ ] ผู้แจ้งซ่อมส่งใบแจ้ง สลับบทบาทเป็นช่าง รับงาน บันทึกประเมิน แล้วรีเฟรชหน้า ใบต้องยังอยู่
- [ ] รีเฟรชหน้า `/pm/dashboard` ต้องไม่เจอ 404
- [ ] ใช้เน็ตอื่น (เช่นเน็ตมือถือ) ลองล็อกอิน `/admin` ต้อง **เข้าไม่ได้**
- [ ] ออกรหัสทดสอบทิ้งหรือลบข้อมูลที่ลองก่อนส่งให้ลูกค้า

## 9. สำรองข้อมูล

เมนู **Cron** เพิ่มงาน "Backup database" เลือก `maintenance_trial_dev` ทุกวัน และเก็บสำเนาไว้นอกเซิร์ฟเวอร์ ควรลองกู้คืนอย่างน้อยหนึ่งครั้ง
เก็บสำเนา `ecosystem.config.cjs` ไว้ในที่ปลอดภัย (ห้ามใส่ใน Git)

## 10. อัปเดตเวอร์ชันภายหลัง

1. สำรองฐานข้อมูลก่อน
2. `git pull` แล้ว `npm ci && npm run build` อัปโหลด `dist` ทับของเดิม
3. ถ้า `server.mjs` เปลี่ยน ให้คัดลอกทับแล้ว `pm2 restart maintenance-api`
4. ถ้ามีไฟล์ใหม่ใน `database/migrations` ให้รัน **เฉพาะไฟล์ใหม่**

เปลี่ยนรหัสผ่าน superadmin: แก้ `ecosystem.config.cjs` แล้วรัน

```bash
cd /www/server/maintenance-api
pm2 delete maintenance-api && pm2 start ecosystem.config.cjs && pm2 save
```

## แก้ปัญหา

| อาการ | สาเหตุที่พบบ่อย |
|---|---|
| หน้าเว็บบอก "เชื่อมต่อ API ... ไม่สำเร็จ" | API ไม่ได้รัน (`pm2 status`, `pm2 logs maintenance-api`) หรือยังไม่ได้ใส่ config ข้อ 7 |
| API ตอบ 403 `local_origin_required` | บรรทัด `Host` ผิด หรือ `MAINTENANCE_TRIAL_WEB_ORIGIN` ไม่ตรงกับโดเมน (เช่น มี/ไม่มี `www`) |
| ตอบ 503 `database_unavailable` | รหัสฐานข้อมูลผิด สิทธิ์ไม่ครบ หรือ MySQL ไม่ได้รัน |
| ตอบ 502 | API หยุดทำงาน |
| รีเฟรชแล้ว 404 | ยังไม่ได้ใส่ `try_files` |
| ล็อกอิน superadmin ไม่ได้จากบางเน็ต | IP ไม่อยู่ในรายการ `allow` |
| แจ้งว่าลองผิดหลายครั้ง | ใส่รหัสผิด 5 ครั้ง รอ 5 นาที |

## ข้อจำกัดที่ต้องรู้

- 1 รหัสทดลองใช้ได้ทีละ 1 คน (ตั้งใจให้เป็นแบบนี้)
- ใบแจ้งซ่อม ผลประเมิน ไฟล์แนบ และสต็อกอะไหล่ เก็บในเบราว์เซอร์นั้นเท่านั้น ย้ายเครื่องหรือล้างข้อมูลเบราว์เซอร์แล้วหาย และ Superadmin ไม่เห็นข้อมูลที่ลูกค้าสร้าง
- พื้นที่เบราว์เซอร์มีจำกัด (ประมาณ 5 MB) ถ้าแนบรูปใหญ่หลายรูปอาจไม่ถูกเก็บ
- ถ้าเคยติดตั้งแบบ 11 ตารางไว้แล้ว ตารางที่เกินมาไม่ถูกใช้ ไม่ต้องทำอะไร
- ผู้ทดลองเลือกบทบาทเองได้ รวมถึง admin และผู้บริหาร
- อีเมลแจ้งเตือน PM ไม่ทำงานบนเว็บจริง (มีเฉพาะตัว dev)
- ข้อความเชิญยังบอกให้เลือกแท็บ "ทดลองใช้งาน" ซึ่งไม่มีแล้ว ให้แก้ข้อความก่อนส่งลูกค้า
- บัญชีตัวอย่างใน `README.md` ใช้ไม่ได้แล้ว
- ยังไม่ได้ทดสอบ Safari, Firefox, มือถือจริง และการใช้งานพร้อมกันจำนวนมาก
