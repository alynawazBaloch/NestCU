<p align="center">
  <img src="assets/banner.svg" alt="NestCU — Your campus. One app." width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React_Native-0.81.5-0b0f14?style=flat-square&logo=react&logoColor=61DAFB&labelColor=0b0f14" alt="React Native" />
  <img src="https://img.shields.io/badge/Expo-54-0b0f14?style=flat-square&logo=expo&logoColor=white&labelColor=0b0f14" alt="Expo" />
  <img src="https://img.shields.io/badge/Express-5-0b0f14?style=flat-square&logo=express&logoColor=white&labelColor=0b0f14" alt="Express" />
  <img src="https://img.shields.io/badge/MongoDB-Atlas-0b0f14?style=flat-square&logo=mongodb&logoColor=47A248&labelColor=0b0f14" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Socket.io-4.8-0b0f14?style=flat-square&logo=socketdotio&logoColor=white&labelColor=0b0f14" alt="Socket.io" />
  <img src="https://img.shields.io/badge/Playwright-172_passing-0b0f14?style=flat-square&logo=playwright&logoColor=2EAD33&labelColor=0b0f14" alt="Tests" />
</p>

<p align="center">
  <a href="#overview">Overview</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#modules">Modules</a> &nbsp;·&nbsp;
  <a href="#security">Security</a> &nbsp;·&nbsp;
  <a href="#configuration">Configuration</a> &nbsp;·&nbsp;
  <a href="#testing">Testing</a> &nbsp;·&nbsp;
  <a href="#build--release">Build</a>
</p>

<img src="assets/divider.svg" width="100%" height="2" alt="" />

## Overview

NestCU brings everyday student life at **COMSATS University Islamabad, Attock Campus** into one mobile app: getting to campus, finding a place to live, buying and selling gear, working on projects, and staying in touch. It is built for students, faculty, and administration, with real-time tracking, peer-to-peer commerce, and academic collaboration behind a single login.

<table>
  <tr>
    <td width="20%" align="center"><b>Rides</b><br/><sub>Live GPS, atomic seats, SOS</sub></td>
    <td width="20%" align="center"><b>Hostels</b><br/><sub>Admin-verified listings</sub></td>
    <td width="20%" align="center"><b>Marketplace</b><br/><sub>Books and tech, with offers</sub></td>
    <td width="20%" align="center"><b>Academic Hub</b><br/><sub>FYP, forum, exam vault</sub></td>
    <td width="20%" align="center"><b>Messaging</b><br/><sub>Context-aware real-time chat</sub></td>
  </tr>
</table>

## Architecture

```mermaid
%%{init: {'theme':'neutral','themeVariables':{'fontFamily':'ui-sans-serif, system-ui, sans-serif','fontSize':'14px'}}}%%
graph TD
    Client["NestCU Mobile App<br/>React Native / Expo"]
    Proxy["Reverse Proxy<br/>Render / Railway / Cloudflare"]
    Backend["Core API<br/>Express.js + Node.js"]
    Socket["Real-Time Gateway<br/>Socket.io"]
    Atlas[("MongoDB Atlas")]
    Cloudinary["Cloudinary CDN<br/>Images and documents"]
    Brevo["Brevo SMTP<br/>OTP email"]
    ExpoPush["Expo Push<br/>FCM / APNs"]

    Client -->|HTTPS| Proxy
    Client <-->|WSS| Socket
    Proxy -->|trust proxy = 1| Backend
    Backend <--> Atlas
    Socket <--> Atlas
    Backend -->|Assets| Cloudinary
    Backend -->|6-digit OTP| Brevo
    Backend -->|Push| ExpoPush
```

## Modules

<details open>
<summary><b>Campus Ride Sharing</b></summary>
<br/>

- **Find and offer rides.** Geocoded pickup points, departure schedule, available seats, and cost splitting.
- **Live driver tracking.** Each ride gets an isolated socket room (`ride:id`) that streams heading, speed, and coordinates to confirmed riders only.
- **Atomic seat reservations.** Requests move from `pending` to `confirmed` or `rejected`, protected against race conditions.
- **Emergency SOS.** One tap broadcasts live trip context and coordinates to emergency contacts.

</details>

<details>
<summary><b>Student Hostels and Housing</b></summary>
<br/>

- **Discovery.** Filter verified hostels by distance from campus, gender policy, and amenities.
- **Admin verification.** New listings need approval before they are public, and editing a price triggers re-review.
- **Landlord reviews.** Verified student ratings and facility reviews, limited to one per user.

</details>

<details>
<summary><b>Books and Tech Marketplace</b></summary>
<br/>

- **Campus commerce.** Buy, sell, or exchange textbooks and tech gear such as laptops, calculators, and components.
- **Category specifications.** RAM, CPU, storage, battery health, and warranty status.
- **Offer negotiation.** Offer, counter-offer, and accept, all inside a chat tied to the listing.
- **Price-drop alerts.** Push notifications when a wishlisted item gets cheaper.

</details>

<details>
<summary><b>Academic Hub</b></summary>
<br/>

- **FYP board.** Pitches, ideas, and team recruiting, tagged by skills and department.
- **Coding forum.** Q&A with code formatting, answer upvoting, and resolution badges for authors.
- **Exam prep vault.** Past papers, lecture slides, and syllabus resources with secure PDF previews through Cloudinary.
- **Study groups.** Course-specific group chats. Non-members receive a `403`.

</details>

<details>
<summary><b>Messaging and Notifications</b></summary>
<br/>

- **Context ribbons.** A chat opened from any listing (ride, book, tech, hostel, FYP) shows that listing at the top.
- **Room authorization.** Socket room membership is validated, so private conversations cannot be joined or observed.
- **Push notifications.** Background alerts through Expo Push.

</details>

<img src="assets/divider.svg" width="100%" height="2" alt="" />

## Security

| Safeguard | Details |
| :--- | :--- |
| **Startup validation** | Checks every required environment variable on boot and aborts if production has missing or placeholder values. |
| **Proxy awareness** | `app.set('trust proxy', 1)` lets the IP rate limiter (6 attempts per 15 minutes) see real clients behind Render, Railway, or Fly. |
| **Campus-only sign-up** | Accepts only `@cuiatk.edu.pk` addresses matching `fa\|sp[0-9]{2}-[a-z]{2,5}-[0-9]{3}@cuiatk.edu.pk`. `ALLOW_ANY_EMAIL` is ignored in production. |
| **Upload inspection** | Raw buffer headers (DOS/PE `MZ`, Linux `ELF`) are checked to reject executables disguised as images or documents. |
| **Kill switch and version gating** | `GET /api/app-config` lets admins enforce a minimum app version or post a maintenance message without redeploying. |
| **Logging hygiene** | Passwords, hashes, OTP codes, and push tokens are stripped. Logs are structured and leveled, with a unique `X-Request-Id` per request. |
| **Defense in depth** | Helmet headers, `express-mongo-sanitize`, `xss-clean`, and sanitized 500 responses in production. |

## Configuration

<details>
<summary><b>Backend</b> &nbsp;<code>backend/.env</code></summary>
<br/>

| Variable | Description | Production |
| :--- | :--- | :---: |
| `PORT` | HTTP server port (default `5000`) | Optional |
| `NODE_ENV` | `development`, `test`, or `production` | Required |
| `MONGODB_URI` | MongoDB Atlas connection string | Required |
| `JWT_ACCESS_SECRET` | 64+ character secret for 15-minute access tokens | Required |
| `JWT_REFRESH_SECRET` | 64+ character secret for 7-day refresh tokens | Required |
| `BREVO_SMTP_USER` | Brevo SMTP username | Required |
| `BREVO_SMTP_KEY` | Brevo SMTP API / master key | Required |
| `BREVO_FROM_EMAIL` | Verified sender address | Required |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name | Required |
| `CLOUDINARY_API_KEY` | Cloudinary API key | Required |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | Required |
| `CLIENT_URL` / `CLIENT_ORIGINS` | Allowed frontend origins for CORS | Required |
| `ALLOW_ANY_EMAIL` | `true` for development and test only | Optional |

</details>

<details>
<summary><b>Frontend</b> &nbsp;<code>frontend/.env</code> or EAS Secrets</summary>
<br/>

| Variable | Description | Production |
| :--- | :--- | :---: |
| `EXPO_PUBLIC_API_URL` | Production HTTPS API URL, e.g. `https://api.nestcu.com/api` | Required |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` | Google Maps key restricted to package `com.nestcu.app` | Required |
| `EAS_PROJECT_ID` | Expo Application Services project ID | EAS builds |

</details>

## Testing

An automated Playwright integration and security suite runs **172 tests** across **13 spec files**.

```bash
cd backend
npm test
```

| Area | Covered |
| :--- | :--- |
| **Auth and domain rules** | Domain enforcement, bcrypt hashing, dual tokens, proxy rate-limit isolation |
| **Socket security** | Blocked unauthorized ride joins, driver location spoofing refused, chat room isolation |
| **Rides and seats** | Route bounds, capacity limits, waitlist promotion, driver ratings |
| **Hostel verification** | Pending states, admin approvals, price-change re-review |
| **Marketplace** | Offer pipelines, price-drop alerts, condition checklists, disguised executable rejection |
| **Academic hub and groups** | FYP joins, Q&A upvotes, member-only study group messages (403) |
| **Admin guards** | Bans and suspensions, report resolution, self-action prevention |

## Database Scripts

```bash
cd backend

# Build and verify indexes (unique email, OTP TTL, geospatial, query)
npm run ensure-indexes

# Create or promote an admin account without touching the database directly
npm run create-admin

# Remove mock users and test listings (refuses to run in production)
npm run purge-test-data -- --confirm
```

## Build and Release

Builds run on Expo Application Services.

```bash
cd frontend

# Install the CLI and sign in
npm install -g eas-cli
eas login

# Development client (native push notifications and tracking)
eas build --profile development --platform android

# Preview APK (internal closed beta)
eas build --profile preview --platform android

# Production app bundle (Google Play)
eas build --profile production --platform android
```

<img src="assets/divider.svg" width="100%" height="2" alt="" />

<p align="center">
  <sub>Built for COMSATS University Islamabad, Attock Campus. All rights reserved.</sub>
</p>
