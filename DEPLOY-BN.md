# 🚀 Live Koro — Step-by-Step Guide (Bangla)

Ei guide diye website ta internet e live korte parbe, **free domain** soho (`*.vercel.app` ba `*.onrender.com`).
2 ta jinish ready korechi: **Vercel** ar **Render** — jekono ekta korlei hobe.

> ⚠️ Age jano: Free hosting e data majhe majhe reset hote pare (user/balance muche jete pare).
> Eta demo/launch test er jonno thik ache. Beshi user ele pore database (Supabase/MongoDB free) bosate hobe.

---

## Option 1: Vercel diye live (fast, free `*.vercel.app` domain)

### Method A — Ei phone er terminal thekei (easiest)
1. Terminal e project folder e jao:
   ```bash
   cd ~/projects/captcha-earn
   ```
   (Ei chat er path: `/data/user/0/ai.antigem/files/home/projects/captcha-earn`)
2. Vercel login koro (browser khulbe, GitHub/Google diye login koro — ami tomar password jani na, tumi nije korbe):
   ```bash
   npx vercel login
   ```
3. Deploy koro:
   ```bash
   npx vercel --prod
   ```
   Prothom bar kichu question korbe — enter diye default dao. Project name `captcha-earn` dao.
4. Seshe ekta link dekhabe jemon: `https://captcha-earn.vercel.app` — **oi tai tomar free domain!** Oi link keu khulle website dekhbe.

### Method B — GitHub diye (computer/browser theke)
1. [github.com](https://github.com) e free account kholo
2. New repository `captcha-earn` banao → folder er sob file upload koro (`public/` folder er bhitore jeno file gulo thake)
3. [vercel.com](https://vercel.com) e GitHub diye login → Add New Project → oi repo select → Deploy
4. `*.vercel.app` link peye jabe

---

## Option 2: Render diye live (free `*.onrender.com` domain)
1. [render.com](https://render.com) e GitHub diye signup koro
2. GitHub e repo te file gulo upload koro (Method B er moto)
3. Render → New + → Web Service → repo select
4. Settings: Build Command `npm install`, Start Command `node server.js`
5. Environment Variables e dao (niche dekho) → Create Web Service
6. `https://captcha-earn.onrender.com` peye jabe (prothom bar 1-2 min lagte pare)

---

## 🔑 Environment Variables (hosting er Settings e bosao)
| Key | Value | Keno |
|---|---|---|
| `ADMIN_PASSWORD` | Tomar nijer password (jemon `amar12345`) | `admin123` public rakhbe na! |
| `TELEGRAM_BOT_TOKEN` | Telegram bot token (niche step dekho) | Withdrawal notification er jonno |
| `TELEGRAM_CHAT_ID` | Tomar Telegram chat id | Notification kake pathabe |

Vercel e: Project → Settings → Environment Variables → Add.
Render e: Environment tab e Add.

---

## ✈️ Telegram Notification Setup (free, 5 minute)
Withdrawal request ele tomar phone e Telegram message asbe.

1. Telegram app kholo → search koro **`@BotFather`**
2. `/newbot` pathao → bot er naam dao (jemon `CaptchaEarn Alert`) → username dao (seshe `bot` thakte hobe, jemon `captchaearn_alert_bot`)
3. BotFather token dekhabe (lomba string) — **copy kore rakho, keu ke dio na**
4. Tomar notun bot er chat kholo → **`/start` ba "hi" likhe pathao** (age pathale bot message pathate parbe na)
5. Browser e ei link kholo (`TOKEN` er jaygay tomar token bosiye):
   ```
   https://api.telegram.org/bot<TOKEN>/getUpdates
   ```
   Ekta lomba lekha asbe — tar moddhe `"chat":{"id":123456789,...}` dekho. Oi **number tai Chat ID**.
6. Hosting er Environment Variables e `TELEGRAM_BOT_TOKEN` ar `TELEGRAM_CHAT_ID` dao → **Redeploy/Restart koro**
7. Website er Admin Panel (`/admin.html`) → ✈️ Telegram section → **Test Message Pathao** button chapo → phone e message ele setup complete ✅

---

## ✅ Live korar por check koro
1. `https://<tomar-domain>` kholo → homepage asche kina
2. Phone number diye login koro (demo OTP screen e dekhabe)
3. Ekta game khelo → balance e ₹0.5 jog holo kina
4. `/admin.html` e giye tomar password dao → income dekho
5. Telegram test button chapo

## 💰 Nijer domain kinte chaile pore
`*.vercel.app` subdomaine pore `.in` domain (~₹500/year, Porket/Hostinger theke) kine Vercel → Settings → Domains e bosale `tomarsite.in` hoye jabe. Eta optional.

## ❓ Problem hole
- **Login OTP asche na?** Demo mode e OTP screen ei dekhay. Real SMS er jonno MSG91/Twilio lagbe (paid).
- **Balance reset hoye gelo?** Free hosting er data reset hoy — eta normal, demo te hobe.
- **Site khulche na?** Hosting er dashboard e Logs dekho; `node server.js` local e chole kina age check koro.

---

## 🆕 Ebar notun kaj (English UI + app install + asol SMS + AdSense)

### 1) Website English hoyeche, logo bosano hoyeche
Homepage ar admin panel — sob English. Logo `public/logo.svg` (AI image tool credential error deoya nay, tai vector logo). Site e header e logo dekhabe.

### 2) App hisabe install (PWA)
Live site kholo → header e **Install App** button chapo → Chrome/Edge e "Add to Home screen" popup asbe → Install koro. Phone e app er moto khulbe ( address bar thakbe na). iOS hole: Safari → Share → Add to Home Screen.

### 3) Asol SMS OTP (MSG91) — account setup step
Ekhono demo OTP screen e dekhay. Asol SMS er jonno:

1. [msg91.com](https://msg91.com) e jao → **Sign Up** → email/phone verify → **KYC** complete koro (PAN/Aadhar ba business doc — eta compulsory)
2. Dashboard e **DLT** section e jao → Entity ID ar sender header (6 digit) add koro. DLT registration na korle India e SMS jay na.
3. **OTP → Templates** e jao → naya template: `Your login OTP is ##OTP##` → DLT template ID link koro → **template ID** copy koro
4. **Auth Key** copy koro (dashboard er upore pabe)
5. Account e **balance recharge** koro (₹100 diye trial chalbe; per SMS ~₹0.15–0.25)
6. Render/Vercel → Environment Variables e 2 ta add koro:
   - `MSG91_AUTHKEY` = auth key
   - `MSG91_OTP_TEMPLATE_ID` = template ID
7. **Redeploy/Restart** koro → abar login try koro → OTP SMS e asbe (screen e ar dekhabe na). Age MSG91 verify kore, tai site e code local e rakha hoy na.
8. Jodi SMS na ase: MSG91 dashboard e **Logs/DLR** dekho; number `91XXXXXXXXXX` format e jacche kina check koro; template `##OTP##` thik ache kina dekho.

> Login page e 45-second resend cooldown ache — baar baar OTP chaple 429 error asbe, eta normal.

### 4) Google AdSense (asol ad income) — account nei hole age banao
1. [google.com/adsense](https://google.com/adsense) e Google account diye signup koro
2. Site URL diye application dao. **Samoy lage (din/mas)**, approval guaranteed na.
3. ⚠️ Free `*.onrender.com` / `*.vercel.app` domain diye approval milbe na — nijer domain (`tomarsite.in`, ~₹500/year) lagbe. Domain kine Render e Custom Domain e bosao.
4. Approval er por AdSense → Ads → Ad unit banao → `ca-pub-...` client ID ar slot ID copy koro
5. Environment Variables e dao: `ADSENSE_CLIENT_ID`, `ADSENSE_SLOT_ID` → Redeploy
6. Ad box e asol ad dekhabe. Na hole demo ad thakbe (labeled).

### 5) Sponsor link system (domain kinte hobe na)
Tumi bolechile domain kinbe na — tai eta-i asol rasta. Step:

1. Live site e jao: `https://captcha-earn-c9ye.onrender.com/admin.html` → password `amar12345` (change korte chaile `.env` e `ADMIN_PASSWORD`)
2. **🔗 Sponsor Links (Your Real Commission)** card-e jao
3. Niche gulo fill koro:
   - **Offer title** — jemon `Join Test App`
   - **Full referral URL** — tumar affiliate link, pura `https://...` (affiliate code link-e thakle-i commission track hoy)
   - **Description** — 1 line offer details
   - **Emoji icon** — jemon 🎁
   - **Estimated ₹ per click** — nijer hisab-er jonno (optional, 0 rakha jay)
   - ✅ **Show this offer on the website** tick thakle link public e dekhabe
4. **＋ Add Sponsor Link** chapo → link website-er **Sponsored Offers** section e chole jabe
5. Koiu visitor link-e chaple admin-er **Sponsor Clicks** barbe, **Sponsor Est. Income** hisab hoye jabe. Link-er niche Edit / Hide / Delete button ache.
6. ⚠️ **Sotti kotha:** website shudhu link dekhay ar click gono kore. Tomake taka dey sponsor company — tar affiliate rules (signup/kin/etc.) puron korle-i commission asbe. Ei site theke kono auto payment nei.

### 6) Asol earning niye sotti kotha
- Site-er dashboard e jei ₹2/visit, ₹1.2/game dekha jay — seta **estimated model**, kono bank e auto taka ase na.
- Asol taka asbe sudhu: (a) AdSense approved + user ad dekhe/click kore, ba (b) sponsor-er affiliate program e user tumar link diye signup/purchase kore.
- **Traffic na hole earning nei.** Age bondhu/groups e link share koro, tarpor AdSense/sponsor link bosao.

### 7) Naya env var gulo ek jaygay
| Key | Value |
|---|---|
| `ADMIN_PASSWORD` | notun password |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Telegram setup (age hoye geche) |
| `MSG91_AUTHKEY` / `MSG91_OTP_TEMPLATE_ID` | real SMS |
| `ADSENSE_CLIENT_ID` / `ADSENSE_SLOT_ID` | real ads |

Sob add korar por **ekbari redeploy** korlei hobe.
