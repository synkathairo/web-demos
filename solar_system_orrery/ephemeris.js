// Solar System Orrery — Ephemeris & 3D Projection Math
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function toJD(ms) { return ms / 86400000 + 2440587.5; }
function normDeg(d) { d = d % 360; return d < 0 ? d + 360 : d; }

function bodyPos(p, ms) {
  const T = (toJD(ms) - 2451545.0) / 36525.0;
  const a = p.a + p.aDot * T;
  const e = p.e + p.eDot * T;
  const L = p.L + p.LDot * T;
  const wBar = p.wBar + p.wBarDot * T;
  let M = normDeg(L - wBar);
  if (M > 180) M -= 360;
  const Mrad = M * DEG2RAD;
  let E = e > 0.75 ? (Mrad >= 0 ? Mrad + 0.85 * e : Mrad - 0.85 * e) : (Mrad + e * Math.sin(Mrad));
  const iters = e > 0.75 ? 12 : 6;
  for (let i = 0; i < iters; i++) {
    const f = E - e * Math.sin(E) - Mrad;
    const fp = 1 - e * Math.cos(E);
    E -= f / Math.max(fp, 1e-6);
  }
  const xo = a * (Math.cos(E) - e);
  const yo = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const r = Math.hypot(xo, yo);
  const nu = Math.atan2(yo, xo) * RAD2DEG;
  const lonDeg = normDeg(wBar + nu);
  const wBarRad = normDeg(wBar) * DEG2RAD;
  return { p, a, e, r, lonDeg, lonRad: lonDeg * DEG2RAD, wBarRad };
}

function moonPhase(ms) {
  const T = (toJD(ms) - 2451545.0) / 36525.0;
  const D = normDeg(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T);
  const M = normDeg(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T);
  const Mp = normDeg(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T);
  const iDeg = 180 - D
    - 6.289 * Math.sin(Mp * DEG2RAD)
    + 2.100 * Math.sin(M * DEG2RAD)
    - 1.274 * Math.sin((2 * D - Mp) * DEG2RAD)
    - 0.658 * Math.sin(2 * D * DEG2RAD)
    - 0.214 * Math.sin(2 * Mp * DEG2RAD)
    - 0.110 * Math.sin(D * DEG2RAD);
  const elongDeg = normDeg(180 - iDeg);
  const ph = elongDeg / 360;
  const illumPct = ((1 + Math.cos(iDeg * DEG2RAD)) / 2) * 100;
  const illumination = Math.round(illumPct);
  let phaseIdx = 0;
  let name = "New Moon";
  if (ph < 0.03 || ph >= 0.97) { phaseIdx = 0; name = "New Moon"; }
  else if (ph < 0.22) { phaseIdx = 1; name = "Waxing Crescent"; }
  else if (ph < 0.28) { phaseIdx = 2; name = "First Quarter"; }
  else if (ph < 0.47) { phaseIdx = 3; name = "Waxing Gibbous"; }
  else if (ph < 0.53) { phaseIdx = 4; name = "Full Moon"; }
  else if (ph < 0.72) { phaseIdx = 5; name = "Waning Gibbous"; }
  else if (ph < 0.78) { phaseIdx = 6; name = "Last Quarter"; }
  else { phaseIdx = 7; name = "Waning Crescent"; }
  return { ph, illumination, illumPct, angleRad: elongDeg * DEG2RAD, name, phaseIdx };
}

function constellationForLon(lonDeg) {
  const d = ((lonDeg % 360) + 360) % 360;
  for (let i = 0; i < ZODIAC_RING.length; i++) {
    const cur = ZODIAC_RING[i];
    const next = ZODIAC_RING[(i + 1) % ZODIAC_RING.length];
    if (cur.start < next.start) {
      if (d >= cur.start && d < next.start) return cur;
    } else {
      if (d >= cur.start || d < next.start) return cur;
    }
  }
  return ZODIAC_RING[0];
}

function bodyUnit3D(lonRad, id) {
  const b3 = BODY_3D[id];
  if (!b3 || b3.incDeg === 0) return { ux: Math.cos(lonRad), uy: Math.sin(lonRad), uz: 0 };
  const inc = b3.incDeg * DEG2RAD;
  const node = b3.nodeDeg * DEG2RAD;
  const u = lonRad - node;
  const cosU = Math.cos(u), sinU = Math.sin(u);
  const cosN = Math.cos(node), sinN = Math.sin(node);
  const cosI = Math.cos(inc), sinI = Math.sin(inc);
  return {
    ux: cosN * cosU - sinN * sinU * cosI,
    uy: sinN * cosU + cosN * sinU * cosI,
    uz: sinU * sinI
  };
}
function project3D(x, y, z) {
  const yaw = state.yawDeg * DEG2RAD;
  const tilt = state.tiltDeg * DEG2RAD;
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
  const rx = x * cosY + y * sinY;
  const ry = -x * sinY + y * cosY;
  return {
    sx: rx,
    sy: -(ry * cosT + z * sinT),
    depth: -ry * sinT + z * cosT
  };
}
function projectOrbitalPointAU(a, e, E, wRad, incRad, nodeRad) {
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cosW = Math.cos(wRad), sinW = Math.sin(wRad);
  const cosN = Math.cos(nodeRad), sinN = Math.sin(nodeRad);
  const cosI = Math.cos(incRad), sinI = Math.sin(incRad);
  const ux = xp * cosW - yp * sinW;
  const uy = xp * sinW + yp * cosW;
  return {
    xAU: ux * cosN - uy * cosI * sinN,
    yAU: ux * sinN + uy * cosI * cosN,
    zAU: uy * sinI
  };
}
function subMoonOffsetAU(m, ms) {
  const days = toJD(ms) - 2451545.0;
  const M = normDeg(m.L0 + (days / m.periodDays) * 360) * DEG2RAD;
  const e = m.e || 0;
  let E = M;
  for (let k = 0; k < 4; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return projectOrbitalPointAU(m.aAU, e, E, (m.wDeg || 0) * DEG2RAD, (m.incDeg || 0) * DEG2RAD, (m.nodeDeg || 0) * DEG2RAD);
}
function earthMoonPerigeeRad(ms) {
  const T = (toJD(ms) - 2451545.0) / 36525.0;
  return normDeg(83.3532465 + 4069.0137287 * T) * DEG2RAD;
}
function earthMoonOffsetAU(earthLonRad, moonAngleRad, ms) {
  const a = 0.00257, e = 0.0549, incRad = 5.145 * DEG2RAD;
  const T = (toJD(ms) - 2451545.0) / 36525.0;
  const nodeRad = normDeg(125.0445 - 1934.1363 * T) * DEG2RAD;
  const mRad = earthLonRad + Math.PI + moonAngleRad;
  const wRad = earthMoonPerigeeRad(ms);
  const rAU = (a * (1 - e * e)) / (1 + e * Math.cos(mRad - wRad));
  const u = mRad - nodeRad;
  const cosU = Math.cos(u), sinU = Math.sin(u);
  const cosN = Math.cos(nodeRad), sinN = Math.sin(nodeRad);
  const cosI = Math.cos(incRad), sinI = Math.sin(incRad);
  return {
    xAU: rAU * (cosN * cosU - sinN * sinU * cosI),
    yAU: rAU * (sinN * cosU + cosN * sinU * cosI),
    zAU: rAU * (sinU * sinI),
    wRad, nodeRad, incRad, a, e
  };
}

function solveSwarmPosAU(idx, daysSinceJ2000) {
  const b = idx << 3;
  const a = SWARM_DATA[b];
  const e = SWARM_DATA[b + 1];
  const inc = SWARM_DATA[b + 2];
  const node = SWARM_DATA[b + 3];
  const w = SWARM_DATA[b + 4];
  let M = (SWARM_DATA[b + 5] + SWARM_DATA[b + 6] * daysSinceJ2000) % (Math.PI * 2);
  if (M < -Math.PI) M += Math.PI * 2;
  else if (M > Math.PI) M -= Math.PI * 2;
  let E = e > 0.7 ? (M >= 0 ? M + 0.85 * e : M - 0.85 * e) : (M + e * Math.sin(M));
  const it = e > 0.7 ? 7 : 3;
  for (let k = 0; k < it; k++) E -= (E - e * Math.sin(E) - M) / Math.max(1 - e * Math.cos(E), 1e-5);
  return projectOrbitalPointAU(a, e, E, w, inc, node);
}
