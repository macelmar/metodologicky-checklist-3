/* Síla testu (power analysis) pro Metodologický checklist. Vlastní numerika bez závislostí.
   Definice odpovídají balíčku R pwr 1.3.0: pwr.t.test (two.sample, one.sample/paired), pwr.t2n.test, pwr.r.test,
   pwr.f2.test, pwr.anova.test, pwr.chisq.test; jednostranný test = alternative "greater".
   Ověřeno proti pwr na mřížce hodnot (skripty k ověření nejsou součástí webu).

   API:
     Power.power(p)       → síla v [0, 1], při neplatném vstupu NaN (důvod vrátí Power.validate(p))
     Power.sampleSize(p)  → { n, nTotal, power } nebo { error: 'český text' }
     Power.minEffect(p)   → nejmenší velikost efektu, při které má test s daným n aspoň sílu p.power, nebo NaN
     Power.validate(p, proRozsah) → null nebo český text chyby
     Power.tests          → popis testů pro formulář
     Power.dist           → distribuční funkce a kvantily (pro testy)
   p = { test: 't2'|'t1'|'r'|'f2'|'anova'|'chisq', es, alpha, sided: 'two'|'one', n, n2, k, u, df, power, ost }
   n: na skupinu u 't2' a 'anova', celkové N u 't1', 'r', 'f2', 'chisq'. n2: jen 't2', velikost druhé skupiny, když se liší
   (jako pwr.t2n.test). es: d u 't2', dz u 't1' (průměr rozdílů dělený jejich SD), r, f², f, w.
   ost: jen 'f2', nepovinné, počet dalších prediktorů v modelu, které se netestují; N = u + v + ost + 1. */
(function () {
  'use strict';

  const EPS = 2.220446049250313e-16;
  const FPMIN = 1e-300;
  const LN_SQRT_2PI = 0.918938533204672741780329736406;   // log(sqrt(2*pi))
  const LN_PI = 1.144729885849400174143427351353;
  const MAXIT = 100000;          // strop iterací řetězových zlomků a řad
  const SERIES_TOL = 1e-17;      // absolutní chyba useknutí Poissonových řad
  const N_MAX = 1e6;

  // ---------- log-gamma, log-beta ----------

  // Stirlingova korekce: lgamma(x) - [(x - 0.5) log x - x + log sqrt(2 pi)], pro x >= 10
  function lgammacor(x) {
    const x2 = 1 / (x * x);
    return (1 / 12 + x2 * (-1 / 360 + x2 * (1 / 1260 + x2 * (-1 / 1680 + x2 * (1 / 1188 +
      x2 * (-691 / 360360 + x2 * (1 / 156 + x2 * (-3617 / 122400)))))))) / x;
  }

  function lgamma(x) {
    if (!(x > 0)) return x === 0 ? Infinity : NaN;
    if (x >= 10) return (x - 0.5) * Math.log(x) - x + LN_SQRT_2PI + lgammacor(x);
    let prod = 1, y = x;
    while (y < 10) { prod *= y; y += 1; }
    return (y - 0.5) * Math.log(y) - y + LN_SQRT_2PI + lgammacor(y) - Math.log(prod);
  }

  // t - log(1 + t), přesně i pro malé t
  function rlog1(t) {
    if (Math.abs(t) > 0.1) return t - Math.log1p(t);
    let p = t * t, s = 0;
    for (let k = 2; k < 40; k++) {
      const term = p / k;
      s += term;
      if (Math.abs(term) <= 1e-17 * s) break;
      p *= -t;
    }
    return s;
  }

  function lbeta(a, b) {
    const p = Math.min(a, b), q = Math.max(a, b);
    if (p >= 10) {
      const corr = lgammacor(p) + lgammacor(q) - lgammacor(p + q);
      return -0.5 * Math.log(q) + LN_SQRT_2PI + corr + (p - 0.5) * Math.log(p / (p + q)) + q * Math.log1p(-p / (p + q));
    }
    if (q >= 10) {
      const corr = lgammacor(q) - lgammacor(p + q);
      return lgamma(p) + corr + p - p * Math.log(p + q) + (q - 0.5) * Math.log1p(-p / (p + q));
    }
    return lgamma(p) + lgamma(q) - lgamma(p + q);
  }

  // log[x^a y^b / B(a, b)], y = 1 - x zadané zvlášť kvůli přesnosti
  function lbetaPre(a, b, x, y) {
    if (a >= 10 && b >= 10) {
      const s = a + b;
      const e1 = (x * s - a) / a, e2 = (y * s - b) / b;
      const corr = lgammacor(a) + lgammacor(b) - lgammacor(s);
      return 0.5 * (Math.log(a) + Math.log(b) - Math.log(s)) - LN_SQRT_2PI - corr - (a * rlog1(e1) + b * rlog1(e2));
    }
    return a * logx(x, y) + b * logx(y, x) - lbeta(a, b);
  }

  // log x pro x = 1 - y; u x blízko 1 přes log1p(-y)
  function logx(x, y) {
    return x < 0.5 ? Math.log(x) : Math.log1p(-y);
  }

  // log[z^a e^-z / Gamma(a)]
  function lgammaPre(a, z) {
    if (a >= 10) return 0.5 * Math.log(a) - LN_SQRT_2PI - a * rlog1((z - a) / a) - lgammacor(a);
    return a * Math.log(z) - z - lgamma(a);
  }

  // log Poissonovy pravděpodobnosti P(J = j), J ~ Po(c)
  function ldpois(j, c) {
    if (j === 0) return -c;
    if (j >= 10) return -0.5 * Math.log(j) - LN_SQRT_2PI - j * rlog1((c - j) / j) - lgammacor(j);
    return -c + j * Math.log(c) - lgamma(j + 1);
  }

  // ---------- neúplná beta a gama funkce ----------

  // řetězový zlomek pro I_x(a, b) (modifikovaná Lentzova metoda)
  function betacf(a, b, x) {
    const qab = a + b, qap = a + 1, qam = a - 1;
    let c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= MAXIT; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-15) break;
    }
    return h;
  }

  // [I_x(a, b), 1 - I_x(a, b)], y = 1 - x
  function betaIncBoth(a, b, x, y) {
    if (!(x > 0)) return [0, 1];
    if (!(y > 0)) return [1, 0];
    const pre = Math.exp(lbetaPre(a, b, x, y));
    if (x < (a + 1) / (a + b + 2)) {
      const v = pre * betacf(a, b, x) / a;
      return [v, 1 - v];
    }
    const v = pre * betacf(b, a, y) / b;
    return [1 - v, v];
  }

  // [P(a, z), Q(a, z)] regularizovaná neúplná gama funkce
  function gammaIncBoth(a, z) {
    if (!(z > 0)) return [0, 1];
    if (z === Infinity) return [1, 0];
    const pre = Math.exp(lgammaPre(a, z));
    if (z < a + 1) {
      let ap = a, del = 1, sum = 1;
      for (let n = 1; n <= MAXIT; n++) {
        ap += 1;
        del *= z / ap;
        sum += del;
        if (del < sum * 1e-16) break;
      }
      const P = pre * sum / a;
      return [P, 1 - P];
    }
    let bb = z + 1 - a, c = 1 / FPMIN, d = 1 / bb, h = d;
    for (let i = 1; i <= MAXIT; i++) {
      const an = -i * (i - a);
      bb += 2;
      d = an * d + bb; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = bb + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-15) break;
    }
    const Q = pre * h;
    return [1 - Q, Q];
  }

  // ---------- Poissonovsky vážené řady (necentrální rozdělení) ----------
  // Sečte sum_j w_j F_j a sum_j w_j (1 - F_j) od módu vah oběma směry.
  // F_j je posloupnost distribučních funkcí s F_{j+1} = F_j - g_j; lg0 = log g_{j0};
  // lgf(j) = log(g_{j+1} / g_j), lgb(j) = log(g_{j-1} / g_j);
  // rf(j) = w_{j+1} / w_j, rb(j) = w_{j-1} / w_j (obě klesají směrem od módu).
  function mixSeries(j0, lw0, rf, rb, F0, G0, lg0, lgf, lgb) {
    const w0 = Math.exp(lw0);
    let lo = w0 * F0, up = w0 * G0;
    let w = w0, F = F0, G = G0, lg = lg0;
    for (let j = j0; j < j0 + MAXIT; j++) {
      const g = Math.exp(lg);
      F -= g; if (F < 0) F = 0;
      G += g; if (G > 1) G = 1;
      lg += lgf(j);
      const r = rf(j);
      w *= r;
      lo += w * F; up += w * G;
      if (r < 1 && w * r <= SERIES_TOL * (1 - r)) break;
    }
    w = w0; F = F0; G = G0; lg = lg0;
    for (let j = j0; j > 0; j--) {
      lg += lgb(j);
      const g = Math.exp(lg);
      F += g; if (F > 1) F = 1;
      G -= g; if (G < 0) G = 0;
      const r = rb(j);
      w *= r;
      lo += w * F; up += w * G;
      if (r < 1 && w * r <= SERIES_TOL * (1 - r)) break;
    }
    return [lo, up];
  }

  // sum_j w_j I_x(a + j, b) a doplněk
  function mixBeta(j0, lw0, rf, rb, a, b, x, y) {
    const a0 = a + j0;
    const ib = betaIncBoth(a0, b, x, y);
    const lx = logx(x, y);
    return mixSeries(j0, lw0, rf, rb, ib[0], ib[1], lbetaPre(a0, b, x, y) - Math.log(a0),
      (j) => lx + Math.log(a + b + j) - Math.log(a + j + 1),
      (j) => Math.log(a + j) - lx - Math.log(a + b + j - 1));
  }

  // sum_j w_j P(a + j, z) a doplněk
  function mixGamma(j0, lw0, rf, rb, a, z) {
    const a0 = a + j0;
    const ig = gammaIncBoth(a0, z);
    const lz = Math.log(z);
    return mixSeries(j0, lw0, rf, rb, ig[0], ig[1], lgammaPre(a0, z) - Math.log(a0),
      (j) => lz - Math.log(a + j + 1),
      (j) => Math.log(a + j) - lz);
  }

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const pick = (both, lower) => (lower === false ? both[1] : both[0]);

  // ---------- normální rozdělení ----------

  function pnormBoth(x) {
    if (x === Infinity) return [1, 0];
    if (x === -Infinity) return [0, 1];
    const half = 0.5 * gammaIncBoth(0.5, x * x / 2)[1];   // P(Z > |x|)
    return x >= 0 ? [1 - half, half] : [half, 1 - half];
  }

  // Acklamův odhad + Halleyovo zpřesnění
  const QA = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const QB = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const QC = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const QD = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];

  function qnorm(p, lower) {
    if (lower === false) return -qnorm(p, true);
    if (!(p >= 0 && p <= 1)) return NaN;
    if (p === 0) return -Infinity;
    if (p === 1) return Infinity;
    let x;
    if (p < 0.02425 || p > 1 - 0.02425) {
      const q = Math.sqrt(-2 * Math.log(p < 0.5 ? p : 1 - p));
      x = (((((QC[0] * q + QC[1]) * q + QC[2]) * q + QC[3]) * q + QC[4]) * q + QC[5]) /
        ((((QD[0] * q + QD[1]) * q + QD[2]) * q + QD[3]) * q + 1);
      if (p > 0.5) x = -x;
    } else {
      const q = p - 0.5, r = q * q;
      x = (((((QA[0] * r + QA[1]) * r + QA[2]) * r + QA[3]) * r + QA[4]) * r + QA[5]) * q /
        (((((QB[0] * r + QB[1]) * r + QB[2]) * r + QB[3]) * r + QB[4]) * r + 1);
    }
    for (let i = 0; i < 5; i++) {
      const pb = pnormBoth(x);
      const e = p < 0.5 ? pb[0] - p : (1 - p) - pb[1];
      const u = e * Math.exp(LN_SQRT_2PI + x * x / 2);
      const dx = u / (1 + x * u / 2);
      x -= dx;
      if (Math.abs(dx) <= 1e-15 * Math.abs(x)) break;
    }
    return x;
  }

  // ---------- centrální t, F, chí-kvadrát ----------

  function ptBoth(t, df) {
    if (t === 0) return [0.5, 0.5];
    if (t === Infinity) return [1, 0];
    if (t === -Infinity) return [0, 1];
    const tt = t * t;
    const tail = 0.5 * betaIncBoth(df / 2, 0.5, df / (df + tt), tt / (df + tt))[0];   // P(T > |t|)
    return t > 0 ? [1 - tail, tail] : [tail, 1 - tail];
  }

  function pfBoth(x, df1, df2) {
    if (!(x > 0)) return [0, 1];
    if (x === Infinity) return [1, 0];
    const den = df1 * x + df2;
    return betaIncBoth(df1 / 2, df2 / 2, df1 * x / den, df2 / den);
  }

  function pchisqBoth(x, df) {
    if (!(x > 0)) return [0, 1];
    return gammaIncBoth(df / 2, x / 2);
  }

  // ---------- necentrální t, F, chí-kvadrát ----------

  // F(t; df, del) pro t >= 0 (Lenth 1989, AS 243), řada od módu Poissonových vah oběma směry:
  // F = Phi(-del) + sum_j [P_j I_x(j + 1/2, df/2) + Q_j I_x(j + 1, df/2)], x = t^2 / (t^2 + df)
  function pntRaw(t, df, del) {
    const ph = pnormBoth(-del);
    if (t === 0) return ph;
    const tt = t * t, x = tt / (tt + df), y = df / (tt + df);
    if (!(y > 0)) return [1, 0];
    const b = df / 2, c = del * del / 2;
    const j0 = Math.floor(c);
    const lp = ldpois(j0, c);
    const odd = mixBeta(j0, lp - Math.LN2, (j) => c / (j + 1), (j) => j / c, 0.5, b, x, y);
    const even = mixBeta(j0, Math.log(Math.sqrt(c) / 2) + lp + lbeta(j0 + 1, 0.5) - 0.5 * LN_PI,
      (j) => c / (j + 1.5), (j) => (j + 0.5) / c, 1, b, x, y);
    const sg = del < 0 ? -1 : 1;
    // 1 - F = sum_j [P_j (1 - I) + Q_j (1 - I)], protože Phi(-del) + sum P_j + sum Q_j = 1
    return [clamp01(ph[0] + odd[0] + sg * even[0]), clamp01(odd[1] + sg * even[1])];
  }

  function pntBoth(t, df, ncp) {
    if (!ncp) return ptBoth(t, df);
    if (t === Infinity) return [1, 0];
    if (t === -Infinity) return [0, 1];
    if (t >= 0) return pntRaw(t, df, ncp);
    const r = pntRaw(-t, df, -ncp);
    return [r[1], r[0]];
  }

  function pnfBoth(x, df1, df2, ncp) {
    if (!ncp) return pfBoth(x, df1, df2);
    if (!(x > 0)) return [0, 1];
    if (x === Infinity) return [1, 0];
    const den = df1 * x + df2, c = ncp / 2, j0 = Math.floor(c);
    return mixBeta(j0, ldpois(j0, c), (j) => c / (j + 1), (j) => j / c, df1 / 2, df2 / 2, df1 * x / den, df2 / den);
  }

  function pnchisqBoth(x, df, ncp) {
    if (!ncp) return pchisqBoth(x, df);
    if (!(x > 0)) return [0, 1];
    if (x === Infinity) return [1, 0];
    const c = ncp / 2, j0 = Math.floor(c);
    return mixGamma(j0, ldpois(j0, c), (j) => c / (j + 1), (j) => j / c, df / 2, x / 2);
  }

  // ---------- kvantily (Brentova metoda, zeroin jako v R) ----------

  function zeroin(f, a, b, fa, fb) {
    if (fa === 0) return a;
    if (fb === 0) return b;
    let c = a, fc = fa;
    for (let it = 0; it < 1000; it++) {
      const prevStep = b - a;
      if (Math.abs(fc) < Math.abs(fb)) {
        a = b; b = c; c = a;
        fa = fb; fb = fc; fc = fa;
      }
      const tolAct = 2 * EPS * Math.abs(b) + 1e-300;
      let newStep = (c - b) / 2;
      if (Math.abs(newStep) <= tolAct || fb === 0) return b;
      if (Math.abs(prevStep) >= tolAct && Math.abs(fa) > Math.abs(fb)) {
        let p, q;
        const cb = c - b;
        if (a === c) {
          const t1 = fb / fa;
          p = cb * t1;
          q = 1 - t1;
        } else {
          const qq = fa / fc, t1 = fb / fc, t2 = fb / fa;
          p = t2 * (cb * qq * (qq - t1) - (b - a) * (t1 - 1));
          q = (qq - 1) * (t1 - 1) * (t2 - 1);
        }
        if (p > 0) q = -q; else p = -p;
        if (p < 0.75 * cb * q - Math.abs(tolAct * q) / 2 && p < Math.abs(prevStep * q / 2)) newStep = p / q;
      }
      if (Math.abs(newStep) < tolAct) newStep = newStep > 0 ? tolAct : -tolAct;
      a = b; fa = fb;
      b += newStep; fb = f(b);
      if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) { c = a; fc = fa; }
    }
    return b;
  }

  // kvantil spojitého rozdělení na (0, inf); both(x) = [dolní, horní] pravděpodobnost
  function qPositive(both, p, lower, start) {
    if (!(p >= 0 && p <= 1)) return NaN;
    if (lower !== false ? p === 0 : p === 1) return 0;
    if (lower !== false ? p === 1 : p === 0) return Infinity;
    const f = lower !== false ? (x) => both(x)[0] - p : (x) => p - both(x)[1];   // rostoucí v x
    let lo = 0, flo = f(0), hi = start, fhi = f(hi);
    while (fhi < 0) {
      lo = hi; flo = fhi; hi *= 2; fhi = f(hi);
      if (!isFinite(hi)) return Infinity;
    }
    return zeroin(f, lo, hi, flo, fhi);
  }

  function qt(p, df, lower) {
    if (!(p >= 0 && p <= 1) || !(df > 0)) return NaN;
    let s, sign = 1;                         // s = horní pravděpodobnost na kladné straně
    if (lower !== false) { if (p < 0.5) { s = p; sign = -1; } else s = 1 - p; } else if (p > 0.5) { s = 1 - p; sign = -1; } else s = p;
    if (s === 0.5) return 0;
    if (s === 0) return sign * Infinity;
    const f = (t) => ptBoth(t, df)[1] - s;   // klesající v t
    let lo = qnorm(s, false), flo = f(lo);   // kvantil t je vždy >= kvantil N(0, 1)
    if (flo < 0) { lo = 0; flo = 0.5 - s; }
    let hi = 2 * lo + 1e-3, fhi = f(hi);
    while (fhi > 0) {
      lo = hi; flo = fhi; hi *= 2; fhi = f(hi);
      if (!isFinite(hi)) return sign * Infinity;
    }
    return sign * zeroin(f, lo, hi, flo, fhi);
  }

  const qf = (p, df1, df2, lower) => (df1 > 0 && df2 > 0 ? qPositive((x) => pfBoth(x, df1, df2), p, lower, 1) : NaN);
  const qchisq = (p, df, lower) => (df > 0 ? qPositive((x) => pchisqBoth(x, df), p, lower, Math.max(1, df)) : NaN);

  // ---------- síla jednotlivých testů (jako pwr) ----------

  function powerCore(q, n) {
    const a = q.alpha, es = q.es;
    switch (q.test) {
      case 't2':
      case 't1': {
        const ts = q.test === 't2' ? 2 : 1;            // tsample v pwr.t.test
        const dve = ts === 2 && q.n2 > 0;              // nestejně velké skupiny
        const nu = dve ? n + q.n2 - 2 : (n - 1) * ts, ncp = es * Math.sqrt(dve ? (n * q.n2) / (n + q.n2) : n / ts);
        if (q.sided === 'two') {
          const qu = qt(a / 2, nu, false);
          return pntBoth(qu, nu, ncp)[1] + pntBoth(-qu, nu, ncp)[0];
        }
        return pntBoth(qt(a, nu, false), nu, ncp)[1];
      }
      case 'r': {                                      // pwr.r.test: Fisherova z s korekcí r / (2(n - 1))
        const ttt = qt(q.sided === 'two' ? a / 2 : a, n - 2, false);
        const rc = Math.sqrt(ttt * ttt / (ttt * ttt + n - 2));
        const zr = Math.atanh(es) + es / (2 * (n - 1)), zrc = Math.atanh(rc), sq = Math.sqrt(n - 3);
        if (q.sided === 'two') return pnormBoth((zr - zrc) * sq)[0] + pnormBoth((-zr - zrc) * sq)[0];
        return pnormBoth((zr - zrc) * sq)[0];
      }
      case 'f2': {                                     // n = N, v = N - u - ost - 1, lambda = f2 (u + v + 1)
        const u = q.u, v = n - u - q.ost - 1;
        return pnfBoth(qf(a, u, v, false), u, v, es * (n - q.ost))[1];
      }
      case 'anova': {                                  // lambda = k n f^2
        const k = q.k, df1 = k - 1, df2 = k * (n - 1);
        return pnfBoth(qf(a, df1, df2, false), df1, df2, k * n * es * es)[1];
      }
      case 'chisq':                                    // lambda = N w^2
        return pnchisqBoth(qchisq(a, q.df, false), q.df, n * es * es)[1];
      default:
        return NaN;
    }
  }

  // ---------- popis testů, kontrola vstupu ----------

  const tests = [
    { id: 't2', label: 't-test pro dvě nezávislé skupiny', es: 'd', needs: [], sidedAllowed: true },
    { id: 't1', label: 't-test pro párová data nebo jeden výběr', es: 'dz', needs: [], sidedAllowed: true },
    { id: 'r', label: 'korelace (Pearsonovo r)', es: 'r', needs: [], sidedAllowed: true },
    { id: 'f2', label: 'lineární regrese (F-test, R²)', es: 'f²', needs: ['u'], sidedAllowed: false },
    { id: 'anova', label: 'ANOVA s jedním faktorem (k skupin)', es: 'f', needs: ['k'], sidedAllowed: false },
    { id: 'chisq', label: 'chí-kvadrát test', es: 'w', needs: ['df'], sidedAllowed: false }
  ];
  const byId = {};
  for (const t of tests) byId[t.id] = t;

  function num(v) {
    if (typeof v === 'string') v = v.trim().replace(',', '.');
    return v === '' || v === null || v === undefined ? NaN : Number(v);
  }

  function normalize(p) {
    p = p || {};
    const t = byId[p.test];
    return {
      test: p.test,
      es: num(p.es), alpha: num(p.alpha), n: num(p.n), n2: num(p.n2), k: num(p.k), u: num(p.u), df: num(p.df), power: num(p.power),
      ost: p.test === 'f2' ? num(p.ost) || 0 : 0,
      sided: t && t.sidedAllowed ? (p.sided === 'one' ? 'one' : 'two') : 'two'
    };
  }

  function minN(q) {
    if (q.test === 'r') return 4;
    if (q.test === 'f2') return q.u + q.ost + 2;       // v = N - u - ost - 1 >= 1
    if (q.test === 'chisq') return 1;
    return 2;
  }

  const total = (q, n) => (q.test === 't2' ? 2 * n : q.test === 'anova' ? q.k * n : n);
  const isInt = (v) => Number.isInteger(v);

  function check(q, forN) {
    if (!byId[q.test]) return 'Neznámý typ testu.';
    if (!(q.es > 0) && !(q.es === 0 && !forN)) return 'Velikost efektu musí být kladné číslo.';
    if (q.test === 'r' && q.es >= 1) return 'Korelace r musí být menší než 1.';
    if (!(q.alpha > 0 && q.alpha <= 0.5)) return 'Hladina α musí být číslo větší než 0 a nejvýš 0,5.';
    if (q.test === 'anova' && !(isInt(q.k) && q.k >= 2)) return 'Počet skupin k musí být celé číslo alespoň 2.';
    if (q.test === 'f2' && !(isInt(q.u) && q.u >= 1)) return 'Počet testovaných prediktorů u musí být celé číslo alespoň 1.';
    if (q.test === 'f2' && !(isInt(q.ost) && q.ost >= 0)) return 'Počet dalších prediktorů musí být celé číslo, nejméně 0.';
    if (q.test === 'chisq' && !(isInt(q.df) && q.df >= 1)) return 'Počet stupňů volnosti df musí být celé číslo alespoň 1.';
    if (forN) {
      if (!(q.power > q.alpha && q.power < 1)) return 'Požadovaná síla musí být větší než α a menší než 1.';
    } else {
      const m = minN(q);
      if (!(q.n >= m && isFinite(q.n))) {
        return 'Velikost vzorku musí být alespoň ' + m + (q.test === 't2' || q.test === 'anova' ? ' na skupinu.' : '.');
      }
    }
    return null;
  }

  // ---------- veřejné API ----------

  function validate(p, forSampleSize) {
    return check(normalize(p), !!forSampleSize);
  }

  function power(p) {
    const q = normalize(p);
    if (check(q, false)) return NaN;
    return clamp01(powerCore(q, q.n));
  }

  // nejmenší celé n se silou >= q.power (síla roste s n): zdvojování, pak půlení intervalu
  function sampleSize(p) {
    const q = normalize(p);
    const err = check(q, true);
    if (err) return { error: err };
    const target = q.power;
    const f = (n) => powerCore(q, n);
    let lo = minN(q), hi = lo, pw = f(hi);
    if (!(pw >= target)) {
      while (!(pw >= target)) {
        if (hi >= N_MAX) return { error: 'Potřebná velikost vzorku přesahuje 1 000 000.' };
        lo = hi;
        hi = Math.min(2 * hi, N_MAX);
        pw = f(hi);
      }
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2), pm = f(mid);
        if (pm >= target) { hi = mid; pw = pm; } else lo = mid;
      }
    }
    return { n: hi, nTotal: total(q, hi), power: clamp01(pw) };
  }

  // nejmenší velikost efektu se silou >= q.power při daném n (síla roste s es): půlení intervalu
  function minEffect(p) {
    const horni = p && p.test === 'r' ? 0.999999 : 10;
    const q = normalize({ ...p, es: horni });
    if (check(q, false) || !(q.power > q.alpha && q.power < 1)) return NaN;
    const f = (es) => powerCore({ ...q, es }, q.n);
    if (!(f(horni) >= q.power)) return NaN;
    let lo = 0, hi = horni;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) >= q.power) hi = m; else lo = m; }
    return hi;
  }

  // distribuční funkce ve stylu R: p*(x, ..., ncp, lowerTail), q*(p, ..., lowerTail)
  const dist = {
    lgamma, lbeta,
    pbeta: (x, a, b, lower) => pick(betaIncBoth(a, b, x, 1 - x), lower),
    pgamma: (x, shape, lower) => pick(gammaIncBoth(shape, x), lower),
    pnorm: (x, lower) => pick(pnormBoth(x), lower),
    qnorm: (p, lower) => qnorm(p, lower),
    pt: (x, df, ncp, lower) => pick(pntBoth(x, df, ncp || 0), lower),
    qt: (p, df, lower) => qt(p, df, lower),
    pf: (x, df1, df2, ncp, lower) => pick(pnfBoth(x, df1, df2, ncp || 0), lower),
    qf: (p, df1, df2, lower) => qf(p, df1, df2, lower),
    pchisq: (x, df, ncp, lower) => pick(pnchisqBoth(x, df, ncp || 0), lower),
    qchisq: (p, df, lower) => qchisq(p, df, lower)
  };

  const Power = { power, sampleSize, minEffect, validate, tests, dist };

  if (typeof window !== 'undefined') window.Power = Power;
  if (typeof module !== 'undefined' && module.exports) module.exports = Power;
})();
