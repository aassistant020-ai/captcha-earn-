# ₹ CaptchaEarn — Game Khelo, Taka Kamao Website

Professional earning website jekhane visitor ra game khele **per game ₹0.5** pabe.

## Ki ki ache

| Feature | Detail |
|---|---|
| ✉️ Free Email OTP Login | Email address → 6-digit code by email → login |
| 🔤 Captcha Typing | Sothik type korle **₹0.5** |
| 🧩 Puzzle Game | 3×3 sliding puzzle solve korle **₹0.5** |
| 📺 Ad Dekha | 5 sec ad dekhe **₹0.5** |
| 💰 Wallet | Balance, game count, earning history |
| 💸 UPI Withdrawal | Min ₹10, UPI ID diye request → owner er kache notification |
| 🔔 Owner Notification | Admin panel e + Telegram e (token dile) |
| 👑 Owner Admin Panel | `/admin.html` — visit, income, users, withdrawal approve/reject |

**Owner income model** (`server.js` er `RATES`):
- Website visit → owner ₹2.0
- Captcha/Puzzle game → owner ₹1.2, user ₹0.5
- Ad dekha → owner ₹2.5, user ₹0.5

## Chalao kivabe (nijer phone/computer e)

```bash
cd captcha-earn
pnpm start        # ba: node server.js
```
Tarpor browser e kholo: `http://localhost:3000`

### Test koro
1. Homepage e email address dao → code pathao → **SMTP configure na thakle demo code screen ei dekhabe**
2. Code diye login koro
3. Captcha type koro / puzzle solve koro / ad dekho → balance e ₹0.5 jog hobe
4. ₹10 hole UPI withdrawal request dao (test er jonno balance kom thakle `data/db.json` te balance bariye test korte paro)
5. Owner panel: `http://localhost:3000/admin.html` → password `admin123` → income ar withdrawal request dekho, Approve/Reject koro

## Internet e live koro (FREE) + Free Domain

Code ready ache, account chara keu domain kinte parbe na — tai free subdomain diye live koro:

### Option A: Vercel (suggest kori) — free `*.vercel.app` domain mile jabe
1. [vercel.com](https://vercel.com) e GitHub diye free signup koro
2. New Project → ei `captcha-earn` folder GitHub e upload kore import koro
3. Environment Variables e dao: `PORT=3000`, `ADMIN_PASSWORD=<tomar password>`
4. Deploy → `https://captcha-earn.vercel.app` type er free domain peye jabe

### Option B: Render / Railway — free `*.onrender.com` / `*.railway.app`
1. [render.com](https://render.com) e signup → New → Web Service → GitHub repo connect
2. Build: `pnpm install` (dependency nei, lagleo), Start: `node server.js`
3. Free `.onrender.com` domain peye jabe

> ⚠️ Free hosting e server ghumiye jete pare / data restart e reset hote pare. Bhalo kore launch korte chaile `.in` domain ~₹500/year kine hosting e bosao (porkot domain registrar theke).

## Live korar age ja ja lagbe (sotti kotha)

1. **Email OTP (free):** Render Free-e SMTP port block thake, tai `.env` e `BREVO_API_KEY` + `BREVO_SENDER_EMAIL` set kore Brevo HTTPS API diye code pathano hoy. Na hole demo code screen e dekhay. India-te real SMS OTP er jonno DLT registration + per-SMS cost lagbe — tai SMS system remove kora hoyeche. OTP **bypass** kono system-e bosano hoy na (security risk).
2. **UPI payment:** Withdrawal request owner er kache asbe, **owner nije GPay/PhonePe theke taka pathabe** — automatic bank payout korte hole RazorpayX er moto licensed payout service lagbe. Admin panel e Approve = paid hisebe mark kora.
3. **Real ad income:** Ad box ekhon placeholder. Real income er jonno Google AdSense (approval lage) er ad code ekhane bosate hobe.
4. **Admin password change koro:** `.env.example` dekhe `ADMIN_PASSWORD` set koro. Default `admin123` public koro na.
5. **Telegram notification (optional, free):** Telegram e @BotFather theke bot banao → token ar tomar chat id `.env` te dao → withdrawal request ele phone e message asbe.

## Files
- `server.js` — backend (email OTP, wallet, game earning, withdrawal, admin API) — Node.js + `nodemailer` lagbe
- `public/index.html` — website
- `public/app.js` — game logic (captcha, puzzle, ad, withdrawal)
- `public/admin.html` + `admin.js` — owner dashboard
- `data/db.json` — database (auto toiri hobe)

## Earning hisab mone rakho
- User: 20 ta game = ₹10 → withdrawal
- Beshi user asle beshi income. Fake/bot game khelle balance barbe na — captcha server miliye dekhe.

## 🆕 Notun (2026-12-19): Free Email OTP, AdSense, Sponsor links, PWA, English UI, Logo

- **English UI:** Website ar admin panel ekhon pura English.
- **Logo:** `public/logo.svg` (AI image tool er credential error hoyechilo, tai vector logo use kora hoyeche).
- **PWA install system:** `manifest.json` + `sw.js` + header e **Install App** button — website ta phone e app hisabe install hobe.
- **Free Email OTP:** Phone/SMS system remove kora hoyeche. Brevo HTTPS API (`BREVO_API_KEY`) diye 6-digit code inbox-e jay (5 min valid, 45-second resend cooldown, resend = notun code). Codes HMAC hash hisebe store hoy. API key na thakle demo code screen-e dekhay. Gmail SMTP Render Free-e chole na (port 465/587 block).
- **Google AdSense:** `.env` e `ADSENSE_CLIENT_ID` ar `ADSENSE_SLOT_ID` set korlei ad box e asol ad bosbe. Na hole demo ad dekhabe.
- **Sponsor link system:** Admin panel e nijer affiliate/referral link bosate parbo. Visitors site-er **Sponsored Offers** section e dekhe click korle click count track hoy. Komishon sponsor company pay kore — website sudhu link dekhay ar click gono kore.
- **`/api/config`** endpoint site ke bolle email-OTP/AdSense connected kina; `/api/sponsors` public sponsor links dey; `/api/sponsor/click` click track kore.
- **Admin income numbers ekhon "estimated" hisebe mark kora** — asol taka sudhu AdSense/sponsor theke asbe.

### ⚠️ Asol earning niye sotti kotha
Site er ₹0.5 per game, ₹2/visit — eta **estimated model**, kono bank theke auto taka ase na. Asol taka paben jodi:
1. AdSense approved hoy (own domain lagbe, free `onrender.com` domain manbe na) **ar** user ad dekhe/click kore, ba
2. Kono sponsor-er affiliate program e tumar referral link diye user signup/kin kore — commission sponsor company theke asbe (site-er sponsor link system diye eta track kora jay, kintu commission site pay kore na).

Bina traffic e kono earning hoy na — tai first step holo user ana.

### Free Email OTP setup (Brevo HTTPS API, ₹0 khorcha)
> Render **Free** plan outbound SMTP ports `25/465/587` block kore — tai Gmail SMTP here chole na. Brevo API HTTPS (443) diye chole.

1. [brevo.com](https://www.brevo.com/) e free signup koro → email verify koro
2. Brevo signup-e je email use korecho, tar **verified default sender**-i use koro (example: `aassistant020@gmail.com`). `email.com` ba onno domain tumar owner na hole Brevo DMARC error dey — naya sender add korte hobe na.
3. Dashboard → uporer-right profile → **SMTP & API** → **API Keys** → **Generate a new API key** → copy koro
4. Render → service → **Environment** e dao:
   - `BREVO_API_KEY` = oi API key
   - `BREVO_SENDER_EMAIL` = `aassistant020@gmail.com` (Brevo-te verified sender)
   - `BREVO_SENDER_NAME` = `CaptchaEarn`
   - `OTP_SECRET` = kichu long random string
5. Save koro → automatic redeploy → login page e email diye code chao → inbox-e (ba Spam) jabe ✅

> Free limit: 300 emails/day — choto site-er jonno onek. Code 5 min valid, 45 sec por resend kora jay — resend korle notun code jay, purono code invalid hoy. Purer SMTP variables thakle-o Brevo key-i age use hoy.

> Kono "OTP bypass" bosano hoy na — tahole keu onno user-er email diye login kore tar balance/UPI withdrawal churi korte parbe.

### Real ad-network setup (free domain-e chole — recommended)
1. Adsterra/PropellerAds type publisher account kholo → website `https://captcha-earn-c9ye.onrender.com/` add koro → approval na hole wait koro
2. **Banner / Native zone** banao → network je **ad code snippet** dey, pura ta copy koro
3. Render → **Environment** e `AD_NETWORK_CODE` namer variable banao → snippet ta value hisebe paste koro → Save + redeploy
4. Site-er **Watch Ad** box-e asol ad dekhabe. Visitor ad dekhle/click korle **network tumake pay kore** — site theke auto taka ase na.
5. Demo note chole jay, kintu "Watch Ad & Earn"₹0.5 reward eta **estimated model-i** thake.

### AdSense setup
1. [google.com/adsense](https://google.com/adsense) e account kholo (own domain lagbe)
2. Site e AdSense code verify koro → Ad unit banao → client ID (`ca-pub-...`) ar slot ID copy koro
3. Environment Variables e `ADSENSE_CLIENT_ID`, `ADSENSE_SLOT_ID` dao → redeploy

### Sponsor link setup (domain lagbe na, kharcha-o nei)
1. `/admin.html` e login koro → **🔗 Sponsor Links** card e jao
2. Offer title, pura referral URL (`https://...`, tumar affiliate code sathe), description, emoji icon, aro "Estimated ₹ per click" (nijer hisab-er jonno, optional) dao → **Add Sponsor Link**
3. Link-ta website-er **Sponsored Offers** section e dekhabe. Visitor click korle admin e **Sponsor Clicks** barbe ar **Sponsor Est. Income** hisab hoye jabe
4. Edit / Hide / Delete button ache. Hide korle link public e dekhabe na
5. ⚠️ website shudhu click gono kore — asol commission pate hole tumar sponsor-er affiliate account thakte hobe ar tar rules manle hobe (signup, purchase, etc.). Kono link diye "guaranteed" income nei.
6. Security: shudhu `http://` / `https://` link accept hoy (`javascript:` block kora hoy).

### App install kora
Site kholo → header e **Install App** button chapo (Chrome/Edge) → phone e app er moto install hobe. iOS e Safari → Share → Add to Home Screen.
