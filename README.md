<!-- ═══════════════════════ HEADER ═══════════════════════ -->
<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=gradient&customColorList=12,14,18,24&height=260&section=header&text=NestCU&fontSize=90&fontColor=ffffff&fontAlignY=38&animation=twinkling&desc=Your%20Campus.%20One%20App.&descSize=26&descAlignY=62&descColor=e0f2fe" width="100%" alt="NestCU banner" />

<a href="https://git.io/typing-svg">
  <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=24&duration=2800&pause=900&color=38BDF8&center=true&vCenter=true&width=760&height=50&lines=%F0%9F%9A%97+Campus+Ride+Sharing+with+Live+GPS;%F0%9F%8F%A0+Verified+Student+Hostels;%F0%9F%93%9A+Books+%26+Tech+Marketplace;%F0%9F%8E%93+FYP+Board%2C+Coding+Forum+%26+Exam+Vault;%F0%9F%92%AC+Real-time+Chat+%26+Push+Notifications;%F0%9F%9B%A1%EF%B8%8F+172+Passing+Tests.+Production-grade+Security." alt="Typing animation" />
</a>

<br/>

<img src="https://img.shields.io/badge/React_Native-0.81.5-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React Native" />
<img src="https://img.shields.io/badge/Expo-54.0.36-000020?style=for-the-badge&logo=expo&logoColor=white" alt="Expo" />
<img src="https://img.shields.io/badge/Node.js-Express_5-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
<img src="https://img.shields.io/badge/MongoDB-Atlas_Mongoose_8-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
<img src="https://img.shields.io/badge/Socket.io-4.8.3-010101?style=for-the-badge&logo=socketdotio&logoColor=white" alt="Socket.io" />
<img src="https://img.shields.io/badge/Tests-172%20Passing-2EAD33?style=for-the-badge&logo=playwright&logoColor=white" alt="Tests" />

<br/><br/>

<img src="https://img.shields.io/badge/Platform-Android-3DDC84?style=flat-square&logo=android&logoColor=white" alt="Android" />
<img src="https://img.shields.io/badge/Campus-COMSATS%20Attock-0EA5E9?style=flat-square" alt="Campus" />
<img src="https://img.shields.io/badge/Status-Production%20Ready-22C55E?style=flat-square" alt="Status" />
<img src="https://img.shields.io/badge/Security-Hardened-EF4444?style=flat-square&logo=letsencrypt&logoColor=white" alt="Security" />

<br/><br/>

**🧭 Quick Nav**

[Overview](#-overview) · [Architecture](#-architecture) · [Features](#-key-modules--features) · [Security](#-production--security-safeguards) · [Env](#-environment-variables) · [Tests](#-automated-test-suite) · [Scripts](#-database-housekeeping-scripts) · [Build](#-building-with-eas-expo-application-services)

</div>

<img src="https://user-images.githubusercontent.com/73097560/115834477-dbab4500-a447-11eb-908a-139a6edaec5c.gif" width="100%" alt="divider" />

## 🌟 Overview

<table>
<tr>
<td width="62%" valign="top">

**NestCU** is an enterprise-grade campus super-app built for the students, faculty, and administration of **COMSATS University Islamabad (Attock Campus)**.

It consolidates daily student life into one secure, reactive mobile experience:

- 📍 **Real-time tracking** for safer commutes
- 🤝 **Peer-to-peer commerce** for books and tech
- 🏘️ **Trusted housing** with admin-verified hostels
- 🧠 **Academic collaboration** from FYP pitches to exam prep

</td>
<td width="38%" align="center" valign="middle">

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=700&size=60&pause=1000&color=38BDF8&center=true&vCenter=true&width=300&height=120&lines=5+Modules;Real-time;Secure;172+Tests" alt="Stats" />

</td>
</tr>
</table>

<img src="https://user-images.githubusercontent.com/73097560/115834477-dbab4500-a447-11eb-908a-139a6edaec5c.gif" width="100%" alt="divider" />

## 🧰 Tech Stack

<div align="center">

<img src="https://skillicons.dev/icons?i=react,expo,nodejs,express,mongodb,socketio,js,ts,cloudinary,github,vscode,postman&perline=12" alt="Tech stack icons" />

</div>

| Layer | Technology |
| :--- | :--- |
| 📱 **Mobile** | React Native 0.81.5 · Expo 54 |
| ⚙️ **API** | Node.js · Express 5 |
| 🗄️ **Database** | MongoDB Atlas · Mongoose 8 |
| ⚡ **Realtime** | Socket.io 4.8.3 (WSS) |
| ☁️ **Media** | Cloudinary CDN |
| ✉️ **Email** | Brevo SMTP (OTP) |
| 🔔 **Push** | Expo Push (FCM / APNs) |
| 🧪 **Testing** | Playwright |

---

## 🏗️ Architecture

```mermaid
%%{init: {'theme':'dark','themeVariables':{'primaryColor':'#0c4a6e','primaryBorderColor':'#38bdf8','lineColor':'#38bdf8','primaryTextColor':'#e0f2fe','fontFamily':'Fira Code'}}}%%
graph TD
    Client["📱 NestCU Mobile App<br/>(React Native / Expo)"]
    Proxy["🌐 Reverse Proxy<br/>(Render / Railway / Cloudflare)"]
    Backend["⚙️ NestCU Core API<br/>(Express.js + Node.js)"]
    Socket["⚡ Real-Time Gateway<br/>(Socket.io WebSockets)"]
    Atlas[("🗄️ MongoDB Atlas")]
    Cloudinary["🖼️ Cloudinary CDN<br/>(Images & Documents)"]
    Brevo["✉️ Brevo SMTP<br/>(Transactional OTP Emails)"]
    ExpoPush["🔔 Expo Push Service<br/>(FCM / APNs)"]

    Client -->|HTTPS API Requests| Proxy
    Client <-->|WSS Live Tracking & Chat| Socket
    Proxy -->|trust proxy = 1| Backend
    Backend <--> Atlas
    Socket <--> Atlas
    Backend -->|Asset Storage| Cloudinary
    Backend -->|6-Digit OTPs| Brevo
    Backend -->|Push Notifications| ExpoPush
```

<img src="https://user-images.githubusercontent.com/73097560/115834477-dbab4500-a447-11eb-908a-139a6edaec5c.gif" width="100%" alt="divider" />

## ✨ Key Modules & Features

<details open>
<summary><b>🚗 1. Campus Ride Sharing</b></summary>
<br/>

| Feature | What it does |
| :--- | :--- |
| 🔎 **Find & Offer Rides** | Geocoded origin/destination pickup points, departure schedule, seats available, cost splitting |
| 📡 **Live Driver GPS** | Socket room isolation (`ride:id`) streaming heading, speed, and coordinates **only** to confirmed riders |
| 🔒 **Atomic Seat Reservations** | Request pipeline (`pending` ➔ `confirmed` / `rejected`) protected against race conditions |
| 🚨 **Emergency SOS** | One-tap alert broadcasting live trip context and coordinates to emergency contacts |

</details>

<details>
<summary><b>🏠 2. Student Hostels & Housing</b></summary>
<br/>

| Feature | What it does |
| :--- | :--- |
| 🧭 **Hostel Discovery** | Filter verified hostels by distance from CUI campus, gender policy, and amenities |
| ✅ **Admin Verification** | Submissions need admin approval before going public; editing prices triggers automatic re-review |
| ⭐ **Landlord Reviews** | Verified student ratings and facility reviews, one review per user |

</details>

<details>
<summary><b>📚 3. Books & 💻 Tech Marketplace</b></summary>
<br/>

| Feature | What it does |
| :--- | :--- |
| 🛒 **Campus Commerce** | Buy, sell, or exchange textbooks and tech gear (laptops, calculators, components) |
| 🧾 **Category Specs** | RAM, CPU, storage, battery health, and warranty status checks |
| 🤝 **Offer Negotiation** | Make offer, counter-offer, and accept pipeline inside context-bound chats |
| 📉 **Price-Drop Alerts** | Push alerts when sellers reduce prices on wishlisted items |

</details>

<details>
<summary><b>🎓 4. Academic Hub</b></summary>
<br/>

| Feature | What it does |
| :--- | :--- |
| 💡 **FYP Discussion Board** | Pitches, ideas, and team recruiting with skills/department tagging |
| 🧑‍💻 **Coding Forum** | Q&A with code syntax formatting, answer upvoting, and author resolution badges |
| 📂 **Exam Prep Vault** | Past papers, lecture slides, syllabus resources, secure Cloudinary PDF previews |
| 👥 **Study Groups** | Course-specific real-time group chats; non-members receive `403` |

</details>

<details>
<summary><b>💬 5. Real-Time Messaging & Notifications</b></summary>
<br/>

| Feature | What it does |
| :--- | :--- |
| 🏷️ **Context Ribbons** | Chats opened from any listing (Ride, Book, Tech, Hostel, FYP) show the active listing header |
| 🛂 **Socket Room Authorization** | Membership validation prevents snooping on private conversations |
| 🔔 **Push Notifications** | Background alerts delivered through Expo Push |

</details>

<img src="https://user-images.githubusercontent.com/73097560/115834477-dbab4500-a447-11eb-908a-139a6edaec5c.gif" width="100%" alt="divider" />

## 🛡️ Production & Security Safeguards

<div align="center">
<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&size=18&duration=3200&pause=800&color=F87171&center=true&vCenter=true&width=700&height=40&lines=Fail-safe+startup+validation;Campus+domain+enforcement;Executable+header+inspection;Kill+switch+%26+version+gating;Defense-in-depth+by+default" alt="Security typing" />
</div>

| 🔐 Safeguard | Details |
| :--- | :--- |
| **Fail-Safe Startup Validation** | Validates all required env vars on boot; aborts immediately if production runs with missing or placeholder keys |
| **Hosting Proxy Support** | `app.set('trust proxy', 1)` so IP rate limiters (6 attempts / 15 min) identify real clients behind Render/Railway/Fly |
| **Campus Domain Enforcement** | Strict `@cuiatk.edu.pk` emails matching `fa\|sp[0-9]{2}-[a-z]{2,5}-[0-9]{3}@cuiatk.edu.pk`; `ALLOW_ANY_EMAIL` is ignored in production |
| **MIME & Executable Inspection** | Raw buffer header checks (DOS/PE `MZ`, Linux `ELF`) reject disguised executables, e.g. `.exe` renamed to `.jpg` |
| **Kill Switch & Version Gating** | Remote `GET /api/app-config` pushes minimum version gates or maintenance messages without redeploying |
| **Logging Hygiene** | Strips passwords, hashes, OTP codes, and push tokens; structured leveled logs with unique `X-Request-Id` |
| **Defense-in-Depth** | Helmet headers, `express-mongo-sanitize`, `xss-clean`, and sanitized 500 responses in production |

---

## ⚙️ Environment Variables

<details>
<summary><b>🖥️ Backend Configuration</b> (<code>backend/.env</code>)</summary>
<br/>

| Variable | Description | Required in Production |
| :--- | :--- | :---: |
| `PORT` | HTTP server port (e.g. `5000`) | No (defaults to `5000`) |
| `NODE_ENV` | Environment mode (`development`, `test`, `production`) | **Yes** |
| `MONGODB_URI` | MongoDB Atlas connection string | **Yes** |
| `JWT_ACCESS_SECRET` | 64+ char cryptographic secret for 15-min access tokens | **Yes** |
| `JWT_REFRESH_SECRET` | 64+ char cryptographic secret for 7-day refresh tokens | **Yes** |
| `BREVO_SMTP_USER` | Brevo SMTP account username | **Yes** |
| `BREVO_SMTP_KEY` | Brevo SMTP API / master key | **Yes** |
| `BREVO_FROM_EMAIL` | Verified sender email address | **Yes** |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name | **Yes** |
| `CLOUDINARY_API_KEY` | Cloudinary API key | **Yes** |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | **Yes** |
| `CLIENT_URL` / `CLIENT_ORIGINS` | Allowed frontend origin URLs for CORS | **Yes** |
| `ALLOW_ANY_EMAIL` | `true` in development/test only (ignored in production) | No |

</details>

<details>
<summary><b>📱 Frontend Configuration</b> (<code>frontend/.env</code> / EAS Secrets)</summary>
<br/>

| Variable | Description | Required in Production |
| :--- | :--- | :---: |
| `EXPO_PUBLIC_API_URL` | Production HTTPS API URL (e.g. `https://api.nestcu.com/api`) | **Yes** |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` | Google Maps API key restricted to package `com.nestcu.app` | **Yes** |
| `EAS_PROJECT_ID` | Expo Application Services Project ID | For EAS builds |

</details>

<img src="https://user-images.githubusercontent.com/73097560/115834477-dbab4500-a447-11eb-908a-139a6edaec5c.gif" width="100%" alt="divider" />

## 🧪 Automated Test Suite

<div align="center">
<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=700&size=22&duration=2500&pause=1000&color=2EAD33&center=true&vCenter=true&width=500&height=40&lines=172+tests+%E2%9C%85;13+spec+files+%E2%9C%85;0+failures+%E2%9C%85" alt="Tests typing" />
</div>

Verified by a Playwright integration and security suite covering **172 tests** across **13 spec files**:

```bash
cd backend
npm test
```

| Area | Coverage |
| :--- | :--- |
| ✅ **Auth Security & Domain Rules** | Strict domain enforcement, bcrypt hashing, dual tokens, proxy rate-limit isolation |
| ✅ **Socket Security & Spoofing** | Unauthorized ride room join prevention, driver location spoofing refusal, chat room isolation |
| ✅ **Campus Rides & Atomic Seats** | Route bounds, capacity limits, waitlist promotion, driver ratings |
| ✅ **Hostel Verification & Re-Review** | Pending states, admin approvals, price-change re-review triggers |
| ✅ **Books & Tech Marketplace** | Offer pipelines, wishlist price-drop alerts, condition checklists, disguised executable rejection |
| ✅ **Academic Hub & Group Chats** | FYP joins, coding Q&A upvotes, member-only study group messages (403) |
| ✅ **Admin Escalation Guards** | User bans/suspensions, report resolutions, self-action prevention |

---

## 🛠️ Database Housekeeping Scripts

```bash
cd backend

# Build and verify all indexes (unique email, TTL on OTP, geospatial, queries)
npm run ensure-indexes

# Create or promote an admin account safely without direct DB edits
npm run create-admin

# Clean up mock users and test listings (guarded against running in production)
npm run purge-test-data -- --confirm
```

---

## 📦 Building with EAS (Expo Application Services)

```bash
cd frontend

# 1. Install EAS CLI and login
npm install -g eas-cli
eas login

# 2. Development Client (supports native push notifications & tracking)
eas build --profile development --platform android

# 3. Preview APK (internal closed beta distribution)
eas build --profile preview --platform android

# 4. Production App Bundle (Google Play Store release)
eas build --profile production --platform android
```

<img src="https://user-images.githubusercontent.com/73097560/115834477-dbab4500-a447-11eb-908a-139a6edaec5c.gif" width="100%" alt="divider" />

## 📄 License & University Notice

This project is built for **COMSATS University Islamabad (Attock Campus)**. All rights reserved.

<div align="center">

<br/>

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&size=18&duration=3000&pause=1200&color=38BDF8&center=true&vCenter=true&width=520&height=36&lines=Built+with+%E2%9D%A4%EF%B8%8F+for+COMSATS+Attock;Your+Campus.+One+App." alt="Footer typing" />

<img src="https://capsule-render.vercel.app/api?type=waving&color=gradient&customColorList=12,14,18,24&height=140&section=footer" width="100%" alt="footer wave" />

</div>
