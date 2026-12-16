import QRCode from 'qrcode';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ROLE_LABEL } from '@/lib/roles';
import { otpauthUri } from '@/lib/domain/totp';
import Flash from '../flash';
import { start2fa, confirm2fa, disable2fa, changeOwnPassword, logoutOtherSessions, startTelegramLink, checkTelegramLink, unlinkTelegram, testTelegram } from './actions';
import { ALERT_ROLES, ALERT_KIND_LABEL, type AlertKind } from '@/lib/domain/notify';
import { botUsername, telegramEnabled } from '@/lib/telegram';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string; setup?: string; pw?: string }> }) {
  const tt = await getTT();
  const s = await requireSession();
  const sp = await searchParams;
  const u = await prisma.user.findUniqueOrThrow({ where: { id: s.uid }, include: { airport: true } });
  const pending = !u.totpEnabled && u.totpSecret;
  const kinds = (Object.keys(ALERT_ROLES) as AlertKind[]).filter((k) => ALERT_ROLES[k].includes(s.role));
  const bot = botUsername();
  const qr = pending ? await QRCode.toDataURL(otpauthUri(u.totpSecret!, u.login), { margin: 1, width: 200 }) : null;

  return (
    <>
      <h1>{tt("Профиль")}</h1>
      {sp.setup && !u.totpEnabled && <div className="err">{tt("Сизнинг ролингиз учун 2 босқичли текширув мажбурий. Давом этиш учун уни ёқинг.")}</div>}
      {s.mustChangePw && <div className="err">{tt("Паролингизни администратор берган. Давом этиш учун ўзингиз янги пароль қўйинг.")}</div>}
      <Flash sp={sp} />
      <div className="grid two">
        <div className="card">
          <h2>{tt("2 босқичли текширув (TOTP)")}</h2>
          <p>{tt("Ҳолат:")}{' '}{u.totpEnabled ? <span className="pill GREEN">{tt("ёқилган")}</span> : <span className="pill muted">{tt("ўчирилган")}</span>}</p>
          {!u.totpEnabled && !pending && (
            <form action={start2fa}>
              <p className="small muted">{tt("Google Authenticator, Microsoft Authenticator ёки бошқа TOTP иловаси керак.")}</p>
              <button className="btn primary">{tt("2FA ни ёқиш")}</button>
            </form>
          )}
          {pending && (
            <form action={confirm2fa}>
              <div className="row-flex" style={{ alignItems: 'flex-start' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr!} alt="2FA QR" width={200} height={200} style={{ border: '1px solid var(--line)', borderRadius: 6 }} />
                <div>
                  <p className="small">{tt("1. QR кодни иловада сканерланг.")}<br />{tt("Ёки калитни қўлда киритинг:")}</p>
                  <code style={{ fontSize: 13, wordBreak: 'break-all' }}>{u.totpSecret!.match(/.{1,4}/g)!.join(' ')}</code>
                  <p className="small">{tt("2. Иловадаги 6 хонали кодни киритинг:")}</p>
                  <div className="row-flex">
                    <input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoComplete="one-time-code" style={{ width: 110, letterSpacing: 4 }} />
                    <button className="btn primary">{tt("Тасдиқлаш")}</button>
                  </div>
                </div>
              </div>
            </form>
          )}
          {u.totpEnabled && (
            <form action={disable2fa} className="row-flex">
              <input name="code" inputMode="numeric" placeholder={tt("жорий код")} maxLength={6} required style={{ width: 120 }} />
              <button className="btn danger">{tt("2FA ни ўчириш")}</button>
            </form>
          )}
        </div>
        <div className="card">
          <h2>{tt("Маълумотлар")}</h2>
          <div>{tt("Логин:")}{' '}<b>{u.login}</b></div>
          <div>{tt("Рол:")}{' '}<b>{tt(ROLE_LABEL[s.role])}</b>{u.airport ? ` · ${tt(u.airport.nameUz)}` : ''}</div>
          <h2 style={{ marginTop: 16 }}>{tt("Паролни ўзгартириш")}</h2>
          <form action={changeOwnPassword} className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <label className="f wide">{tt("Жорий пароль")}<input type="password" name="current" autoComplete="current-password" required /></label>
            <label className="f">{tt("Янги пароль")}<input type="password" name="password" autoComplete="new-password" required /></label>
            <label className="f">{tt("Такрор")}<input type="password" name="password2" autoComplete="new-password" required /></label>
            <label className="f">&nbsp;<button className="btn primary">{tt("Ўзгартириш")}</button></label>
          </form>
          <h2 style={{ marginTop: 16 }}>{tt("Сессиялар")}</h2>
          <form action={logoutOtherSessions} className="row-flex">
            <span className="small muted" style={{ flex: 1 }}>{tt("Телефон ёки компьютер йўқолса — бошқа барча қурилмалардаги киришларни ёпинг (шу қурилма қолади).")}</span>
            <button className="btn danger">{tt("Бошқа қурилмалардан чиқиш")}</button>
          </form>
        </div>
        <div className="card">
          <h2>{tt("Telegram огоҳлантиришлари")}</h2>
          <p>{tt("Ҳолат:")}{' '}{u.telegramChat ? <span className="pill GREEN">{tt("боғланган")}</span> : <span className="pill muted">{tt("боғланмаган")}</span>}</p>
          <p className="small muted">{tt("Сизнинг ролингиз бўйича юбориладиган хабарлар{0}: {1}. Хабарларда нарх ва таннарх рақамлари бўлмайди.", u.airport ? tt(" (фақат {0})", tt(u.airport.nameUz)) : '', kinds.length ? kinds.map((k) => tt(ALERT_KIND_LABEL[k])).join(', ') : tt("йўқ"))}</p>
          {!telegramEnabled() && <p className="small muted">{tt("Telegram бот ҳали созланмаган.")}</p>}
          {telegramEnabled() && !u.telegramChat && !u.telegramLinkCode && (
            <form action={startTelegramLink}><button className="btn primary">{tt("Telegram боғлаш")}</button></form>
          )}
          {telegramEnabled() && !u.telegramChat && u.telegramLinkCode && (
            <form action={checkTelegramLink}>
              <p className="small">{tt("1. Telegram'да")}{' '}{bot ? <a href={`https://t.me/${bot}?start=${u.telegramLinkCode}`} target="_blank" rel="noreferrer">@{bot}</a> : tt("AviaGMS ботини")}{' '}{tt("очинг ва қуйидагини юборинг:")}</p>
              <code style={{ fontSize: 15 }}>/start {u.telegramLinkCode}</code>
              <p className="small">{tt("2. Сўнг шу тугмани босинг:")}</p>
              <button className="btn primary">{tt("Текшириш")}</button>
            </form>
          )}
          {u.telegramChat && (
            <div className="row-flex">
              <form action={testTelegram}><button className="btn">{tt("Синов хабари")}</button></form>
              <form action={unlinkTelegram}><button className="btn danger">{tt("Узиш")}</button></form>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
