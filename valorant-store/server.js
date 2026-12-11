// 特戰英豪 每日商店 / 夜市 查詢 — 後端
// 無任何第三方套件，需 Node.js 18 以上（使用內建 fetch）。
// 瀏覽器無法直接呼叫 Riot 的商店 API（沒有 CORS），所以由這支伺服器代為轉送。
// 伺服器不會儲存、也不會記錄任何 token。

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = join(fileURLToPath(new URL('.', import.meta.url)), 'public');

const VP = '85ad13f7-3d1b-5128-9eb2-7cd8ee0b5741'; // 特戰點數
const RP = 'e59aa87c-4cbf-517a-5983-6e81511be9b7'; // 輻能點數
const KC = '85ca954a-41f2-ce94-9b45-8ca3dd39a00d'; // 王國點數

const AUTH_URL =
  'https://auth.riotgames.com/authorize?redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in' +
  '&client_id=play-valorant-web-prod&response_type=token%20id_token&nonce=1&scope=account%20openid';

// Riot 的 region → 商店伺服器 shard
const REGION_TO_SHARD = { na: 'na', latam: 'na', br: 'na', eu: 'eu', ap: 'ap', kr: 'kr' };
const SHARDS = new Set(['na', 'eu', 'ap', 'kr']);
const LANGS = new Set(['zh-TW', 'zh-CN', 'en-US', 'ja-JP', 'ko-KR']);

const CLIENT_PLATFORM = Buffer.from(
  JSON.stringify({
    platformType: 'PC',
    platformOS: 'Windows',
    platformOSVersion: '10.0.19042.1.256.64bit',
    platformChipset: 'Unknown',
  }),
).toString('base64');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- 遊戲資料（valorant-api.com，公開資料）----------

const ASSET_TTL = 6 * 60 * 60 * 1000;
const assetCache = new Map(); // lang -> { at, promise }

async function getJson(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new HttpError(res.status, `${url} 回應 ${res.status}`);
  return res.json();
}

function loadAssets(lang) {
  const hit = assetCache.get(lang);
  if (hit && Date.now() - hit.at < ASSET_TTL) return hit.promise;
  const base = 'https://valorant-api.com/v1';
  const promise = Promise.all([
    getJson(`${base}/weapons/skins?language=${lang}`),
    getJson(`${base}/contenttiers?language=${lang}`),
    getJson(`${base}/bundles?language=${lang}`),
    getJson(`${base}/version`),
  ]).then(([skins, tiers, bundles, version]) => {
    const tierMap = new Map(
      tiers.data.map((t) => [
        t.uuid,
        { name: t.displayName, rank: t.rank, icon: t.displayIcon, color: `#${(t.highlightColor || 'ffffff').slice(0, 6)}` },
      ]),
    );
    const skinMap = new Map(); // 商店用的是「第一級」的 uuid，也順便收 skin 本身的 uuid
    for (const s of skins.data) {
      if (!s.levels?.length) continue;
      const video = [...s.levels].reverse().find((l) => l.streamedVideo)?.streamedVideo || null;
      const info = {
        uuid: s.uuid,
        name: s.displayName,
        image: s.levels[0].displayIcon || s.chromas?.[0]?.fullRender || s.displayIcon,
        tier: tierMap.get(s.contentTierUuid) || null,
        video,
        levels: s.levels.length,
        chromas: s.chromas?.length || 0,
      };
      skinMap.set(s.levels[0].uuid, info);
      skinMap.set(s.uuid, info);
    }
    const bundleMap = new Map(bundles.data.map((b) => [b.uuid, { name: b.displayName, image: b.displayIcon }]));
    return { skinMap, tierMap, bundleMap, clientVersion: version.data.riotClientVersion };
  });
  promise.catch(() => assetCache.delete(lang));
  assetCache.set(lang, { at: Date.now(), promise });
  return promise;
}

// ---------- Riot 驗證與商店 ----------

function tokensFromRedirect(location) {
  const hash = location.split('#')[1] || '';
  const p = new URLSearchParams(hash);
  return { accessToken: p.get('access_token'), idToken: p.get('id_token') };
}

// 用 ssid cookie 重新取得 token（可選）
async function reauthWithSsid(ssid) {
  const res = await fetch(AUTH_URL, {
    redirect: 'manual',
    headers: { Cookie: `ssid=${ssid}`, 'User-Agent': 'Mozilla/5.0' },
  });
  const location = res.headers.get('location') || '';
  const tokens = tokensFromRedirect(location);
  if (!tokens.accessToken) throw new HttpError(401, 'ssid 無效或已過期，請改用貼上網址的方式登入');
  return tokens;
}

async function riot(url, { token, entitlement, clientVersion, method = 'GET', body } = {}) {
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  if (entitlement) headers['X-Riot-Entitlements-JWT'] = entitlement;
  if (clientVersion) {
    headers['X-Riot-ClientVersion'] = clientVersion;
    headers['X-Riot-ClientPlatform'] = CLIENT_PLATFORM;
  }
  const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    throw new HttpError(401, 'Riot 拒絕了這個登入資訊（token 可能已過期，大約 1 小時就會失效），請重新登入一次');
  }
  if (!res.ok) throw new HttpError(502, `Riot 伺服器回應 ${res.status}`);
  return res.json();
}

async function resolveShard(accessToken, idToken, fallback) {
  if (!idToken) return fallback;
  try {
    const geo = await riot('https://riot-geo.pas.si.riotgames.com/pas/v1/product/valorant', {
      token: accessToken,
      method: 'PUT',
      body: { id_token: idToken },
    });
    return REGION_TO_SHARD[geo?.affinities?.live] || fallback;
  } catch {
    return fallback;
  }
}

function skinOffer(assets, itemId, extra = {}) {
  const skin = assets.skinMap.get(itemId);
  return {
    id: itemId,
    name: skin?.name || '未知造型',
    image: skin?.image || null,
    tier: skin?.tier || null,
    video: skin?.video || null,
    levels: skin?.levels || 0,
    chromas: skin?.chromas || 0,
    ...extra,
  };
}

function shapeStore(store, assets) {
  const panel = store.SkinsPanelLayout || {};
  const storeOffers = panel.SingleItemStoreOffers || [];
  const daily = (panel.SingleItemOffers || []).map((id) => {
    const offer = storeOffers.find((o) => o.OfferID === id || o.Rewards?.some((r) => r.ItemID === id));
    return skinOffer(assets, id, { price: offer?.Cost?.[VP] ?? null });
  });

  let nightMarket = null;
  if (store.BonusStore?.BonusStoreOffers?.length) {
    nightMarket = {
      remaining: store.BonusStore.BonusStoreRemainingDurationInSeconds,
      items: store.BonusStore.BonusStoreOffers.map((o) => {
        const itemId = o.Offer?.Rewards?.[0]?.ItemID || o.Offer?.OfferID;
        return skinOffer(assets, itemId, {
          price: o.Offer?.Cost?.[VP] ?? null,
          discountPrice: o.DiscountCosts?.[VP] ?? null,
          discountPercent: o.DiscountPercent ?? 0,
          seen: !!o.IsSeen,
        });
      }),
    };
  }

  const bundles = (store.FeaturedBundle?.Bundles || []).map((b) => {
    const info = assets.bundleMap.get(b.DataAssetID);
    return {
      id: b.DataAssetID,
      name: info?.name || '組合包',
      image: info?.image || null,
      price: b.TotalDiscountedCost?.[VP] ?? null,
      basePrice: b.TotalBaseCost?.[VP] ?? null,
      itemCount: b.Items?.length || b.ItemOffers?.length || 0,
      remaining: b.DurationRemainingInSeconds ?? store.FeaturedBundle.BundleRemainingDurationInSeconds,
    };
  });

  return { daily: { remaining: panel.SingleItemOffersRemainingDurationInSeconds, items: daily }, nightMarket, bundles };
}

async function queryStore({ accessToken, idToken, ssid, shard, lang }) {
  if (ssid && !accessToken) ({ accessToken, idToken } = await reauthWithSsid(ssid));
  if (!accessToken) throw new HttpError(400, '缺少登入資訊');

  const assets = await loadAssets(lang);
  const [ent, user] = await Promise.all([
    riot('https://entitlements.auth.riotgames.com/api/token/v1', { token: accessToken, method: 'POST', body: {} }),
    riot('https://auth.riotgames.com/userinfo', { token: accessToken }),
  ]);
  const puuid = user.sub;
  const usedShard = await resolveShard(accessToken, idToken, shard);
  const opts = { token: accessToken, entitlement: ent.entitlements_token, clientVersion: assets.clientVersion };
  const pd = `https://pd.${usedShard}.a.pvp.net`;

  const [store, wallet] = await Promise.all([
    riot(`${pd}/store/v3/storefront/${puuid}`, { ...opts, method: 'POST', body: {} }),
    riot(`${pd}/store/v1/wallet/${puuid}`, opts).catch(() => null),
  ]);

  return {
    player: { name: user.acct?.game_name || '', tag: user.acct?.tag_line || '' },
    shard: usedShard,
    wallet: wallet ? { vp: wallet.Balances?.[VP] ?? 0, rp: wallet.Balances?.[RP] ?? 0, kc: wallet.Balances?.[KC] ?? 0 } : null,
    ...shapeStore(store, assets),
    fetchedAt: Date.now(),
  };
}

// 示範資料：用真實造型資料隨機組一個商店，方便沒登入時看畫面
async function demoStore(lang) {
  const assets = await loadAssets(lang);
  const prices = [875, 1275, 1775, 2175, 2475];
  const skins = [...new Map([...assets.skinMap.values()].map((s) => [s.uuid, s])).values()].filter(
    (s) => s.tier && s.image,
  );
  const pick = (n) => {
    const out = [];
    while (out.length < n) {
      const s = skins[Math.floor(Math.random() * skins.length)];
      if (!out.includes(s)) out.push(s);
    }
    return out;
  };
  const bundleList = [...assets.bundleMap.entries()].filter(([, b]) => b.image);
  const [bundleId, bundle] = bundleList[Math.floor(Math.random() * bundleList.length)];
  return {
    player: { name: '示範玩家', tag: 'DEMO' },
    shard: 'ap',
    demo: true,
    wallet: { vp: 3650, rp: 40, kc: 8200 },
    daily: {
      remaining: 13 * 3600 + 25 * 60,
      items: pick(4).map((s) => skinOffer(assets, s.uuid, { price: prices[s.tier.rank] })),
    },
    nightMarket: {
      remaining: 9 * 86400 + 5 * 3600,
      items: pick(6).map((s) => {
        const pct = 10 + Math.floor(Math.random() * 40);
        const price = prices[s.tier.rank];
        return skinOffer(assets, s.uuid, {
          price,
          discountPercent: pct,
          discountPrice: Math.round((price * (100 - pct)) / 100),
          seen: false,
        });
      }),
    },
    bundles: [{ id: bundleId, ...bundle, price: 7100, basePrice: 8700, itemCount: 5, remaining: 6 * 86400 }],
    fetchedAt: Date.now(),
  };
}

// ---------- HTTP 伺服器 ----------

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

function send(res, status, data, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > 64 * 1024) throw new HttpError(413, '資料太大');
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new HttpError(400, '格式錯誤');
  }
}

const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/store' && req.method === 'POST') {
      const b = await readBody(req);
      const lang = LANGS.has(b.lang) ? b.lang : 'zh-TW';
      const shard = SHARDS.has(b.shard) ? b.shard : 'ap';
      return send(res, 200, await queryStore({ accessToken: str(b.accessToken), idToken: str(b.idToken), ssid: str(b.ssid), shard, lang }));
    }
    if (url.pathname === '/api/demo' && req.method === 'GET') {
      const lang = LANGS.has(url.searchParams.get('lang')) ? url.searchParams.get('lang') : 'zh-TW';
      return send(res, 200, await demoStore(lang));
    }
    if (url.pathname === '/api/auth-url') return send(res, 200, { url: AUTH_URL });
    if (req.method !== 'GET') throw new HttpError(405, '不支援的方法');

    const rel = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^([/\\])+/, '');
    if (rel.startsWith('..')) throw new HttpError(404, '找不到');
    const file = await readFile(join(PUBLIC_DIR, rel)).catch(() => null);
    if (!file) throw new HttpError(404, '找不到');
    return send(res, 200, file, MIME[extname(rel)] || 'application/octet-stream');
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error('[錯誤]', err.message); // 不印出 token
    return send(res, status, { error: status === 500 ? '伺服器發生錯誤，請稍後再試' : err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`特戰英豪商店查詢已啟動： http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
});
