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
