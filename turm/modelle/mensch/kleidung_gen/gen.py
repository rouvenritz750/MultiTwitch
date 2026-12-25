import sys
STUFE = int(sys.argv[1]) if len(sys.argv) > 1 else 1
import lib
lib.STUFE = STUFE
import numpy as np
lib.rng = np.random.default_rng(7 + STUFE)
from lib import *
import teile
from teile3 import *
# =====================================================================
# Farben je Stufe
# =====================================================================
FARBEN = {
 1: dict(wams=(0.40, 0.22, 0.13), hose=(0.30, 0.33, 0.38), gamasche=(0.50, 0.45, 0.36), schuh=(0.20, 0.12, 0.07),
         sohle=(0.12, 0.08, 0.05), gurt=(0.28, 0.16, 0.08), eisen=(0.30, 0.30, 0.31), gugel=(0.20, 0.31, 0.15)),
 2: dict(wams=(0.60, 0.53, 0.40), hose=(0.24, 0.22, 0.17), gamasche=(0.50, 0.45, 0.36), schuh=(0.17, 0.10, 0.06),
         sohle=(0.10, 0.07, 0.04), gurt=(0.20, 0.12, 0.07), eisen=(0.32, 0.32, 0.33), gugel=(0.16, 0.26, 0.14)),
 3: dict(wams=(0.55, 0.50, 0.40), hose=(0.18, 0.17, 0.16), gamasche=(0.50, 0.45, 0.36), schuh=(0.13, 0.08, 0.05),
         sohle=(0.08, 0.05, 0.03), gurt=(0.16, 0.09, 0.05), eisen=(0.55, 0.56, 0.58), gugel=(0.45, 0.08, 0.07)),
}[STUFE]
C = FARBEN
mat('wams', C['wams'], 0.92)
mat('hose', C['hose'], 0.9)
mat('gamasche', C['gamasche'], 0.95)
mat('gamasche_dunkel', tuple(c * 0.75 for c in C['gamasche']), 0.95)
mat('schuh', C['schuh'], 0.62)
mat('sohle', C['sohle'], 0.8)
mat('gurt', C['gurt'], 0.55)
mat('gurt_kante', tuple(c * 0.7 for c in C['gurt']), 0.6)
mat('eisen', C['eisen'], 0.42, 0.85)
mat('gugel', C['gugel'], 0.93)
mat('leinen', (0.80, 0.76, 0.66), 0.9)
mat('messing', (0.72, 0.55, 0.25), 0.35, 0.9)
mat('leder', (0.30, 0.18, 0.10), 0.55)
mat('leder_dunkel', (0.18, 0.10, 0.06), 0.6)
mat('stiefel', (0.17, 0.10, 0.06), 0.5)
mat('handschuh', (0.36, 0.23, 0.13), 0.6)
mat('umhang', C['gugel'], 0.92)
mat('gambeson', C['wams'], 0.93)
mat('naht', tuple(c * 0.62 for c in C['wams']), 0.95)

def gemeinsam_guertel_gurt(W, G_ROCK, extra_flaechen=(), cape=None):
    GUERTEL = guertel([W['P'][(W['zs'] > 0.97) & (W['zs'] < 1.04)], G_ROCK[:12]], rock_G=G_ROCK)
    return GUERTEL

if STUFE == 1:
    W = wams_oben('wams')
    Vr, Fr, G_ROCK = rock(1.006, 0.655, 0.008, 0.055, 0.019)
    emit("becken_wams = " + fac(Vr, Fr) + " | " + MAT['wams'] + " | smooth(65)")
    hose('hose')
    gamaschen()
    schuhe()
    GUERTEL = gemeinsam_guertel_gurt(W, G_ROCK)
    GUG = gugel(W, extra_wolken=[GUERTEL[0]])
    G_, rho_, env_, zz_, th_ = GUG
    flaechen = [grid_tris(W['P']), grid_tris(W['arm'][6]), grid_tris(W['arm'][6] * np.array([-1, 1, 1])), grid_tris(G_), grid_tris(GUERTEL[0][None].repeat(2, 0) + np.array([[[0, 0, 0.016]], [[0, 0, -0.016]]]))]
    GURT = koechergurt(flaechen, oesen=koecher_oesen(STUFE))
    tasche(GUERTEL)
    armschutz(W)

elif STUFE == 2:
    MAT_HAUPT['gambeson'] = 'wams'
    W = wams_oben('gambeson', off0=0.017, offa0=0.013, falt=0.5, bausch=0.25, stepp_t=stepp_rumpf(26, 0.0065, quer=0.003), stepp_a=stepp_arm(12, 0.006),
                  aermel='aermel', hals=(0.078, 0.072), unter_guertel=False, aermel_weite=0.004, hemd=False, kappe_z=1.55)
    Vr, Fr, G_ROCK = rock(1.006, 0.62, 0.018, 0.035, 0.006, stepp=34, stepp_tiefe=0.004, nt=160)
    emit("becken_gambeson = " + fac(Vr, Fr) + " | " + MAT['wams'] + " | smooth(65)")
    stehkragen('gambeson', 'wams')
    knopfleiste(W, name='gambeson', extra=0.0)
    hose('hose')
    stiefel('stiefel')
    GK = kuerass(W, 'lederbrust', 'leder')
    GUERTEL = gemeinsam_guertel_gurt(W, G_ROCK)
    flaechen0 = [grid_tris(W['P']), grid_tris(W['arm'][6]), grid_tris(W['arm'][6] * np.array([-1, 1, 1])), grid_tris(GK)]
    schulterriemen(GK, 'lederbrust', 'leder_dunkel', flaechen=np.vstack(flaechen0))
    armschutz(W, 'armschiene', mat_='leder', extra_off=0.009)
    handschuh('handschuh', 'handschuh', W=W)
    P_al = W['arm'][6]
    Pw = W['P'].reshape(-1, 3)
    UM = umhang([Pw[Pw[:, 2] < 1.5], GK, P_al[:40], (P_al * [-1, 1, 1])[:40], G_ROCK], 'umhang', 'umhang')
    flaechen = flaechen0 + [grid_tris(GUERTEL[0][None].repeat(2, 0) + np.array([[[0, 0, 0.016]], [[0, 0, -0.016]]]))]
    GURT = koechergurt(flaechen, oesen=koecher_oesen(STUFE), mat_='leder_dunkel')
    tasche(GUERTEL)


elif STUFE == 3:
    mat('kette', (0.36, 0.37, 0.39), 0.45, 0.9)
    mat('stahl', (0.66, 0.67, 0.70), 0.28, 0.95)
    mat('wappen', (0.11, 0.19, 0.44), 0.88)
    mat('wappen_dunkel', (0.05, 0.08, 0.20), 0.9)
    mat('weiss', (0.90, 0.89, 0.84), 0.85)
    mat('gold', (0.80, 0.60, 0.20), 0.35, 0.85)
    mat('feder', (0.66, 0.07, 0.06), 0.9)
    mat('aketon', (0.42, 0.18, 0.13), 0.93)
    mat('naht', (0.26, 0.11, 0.08), 0.95)
    MAT_HAUPT['aketon'] = 'aketon'
    W = wams_oben('aketon', off0=0.010, offa0=0.009, falt=0.4, bausch=0.2, stepp_t=stepp_rumpf(26, 0.004), stepp_a=stepp_arm(12, 0.005),
                  aermel='aermel', hals=(0.078, 0.072), unter_guertel=False, hemd=False, kappe_z=1.55)
    stehkragen('aketon', 'aketon')
    hose('hose')
    stiefel('stiefel', z_schaft=0.47)
    kettenaermel(W)
    KR = kettenrock(W)
    BP = brustplatte(W)
    Pw = W['P'].reshape(-1, 3)
    wolk = [BP, Pw[Pw[:, 2] > 1.38]] + [KR[k] for k in KR]
    WR = wappenrock(wolk)
    emblem(WR['vorn'])
    for k in WR: borte(WR[k], 'wappenrock', k)
    # Ring-Hülle für den Gürtel (Wappenrock + Kettenrock)
    zzg = np.arange(1.06, 0.80, -0.006); ntg = 160
    envg = huelle_karte([WR['vorn'], WR['hinten']] + [KR[k] for k in KR], zzg, ntg, ax=(0.0, YC))
    envg = fill_z(envg)
    thg = np.linspace(0, 2 * np.pi, ntg, endpoint=False)
    G_RING = np.stack([envg * np.cos(thg), YC + envg * np.sin(thg), np.repeat(zzg[:, None], ntg, 1)], 2)
    GUERTEL = guertel([G_RING[(zzg > 0.97) & (zzg < 1.04)]], rock_G=G_RING)
    SP = schulterstuecke(W)
    helm()
    plattenhandschuh(W)
    P_al = W['arm'][6]
    UM = umhang([Pw[Pw[:, 2] < 1.5], BP, WR['hinten'], P_al[:40], (P_al * [-1, 1, 1])[:40], G_RING, SP], 'umhang', 'umhang')
    flaechen = [grid_tris(BP), grid_tris(W['arm'][6]), grid_tris(W['arm'][6] * np.array([-1, 1, 1])), grid_tris(WR['vorn'], False), grid_tris(WR['hinten'], False),
                grid_tris(GUERTEL[0][None].repeat(2, 0) + np.array([[[0, 0, 0.016]], [[0, 0, -0.016]]]))]
    GURT = koechergurt(flaechen, oesen=koecher_oesen(STUFE), mat_='leder_dunkel')
    tasche(GUERTEL)

# ---------- Dreiecksbudget: Reduktion je Teil ----------
DEZ = {'becken_wams': 0.30, 'rumpf_gugel': 0.33, 'rumpf_wams': 0.45, 'fuss_l_schuh': 0.22, 'fuss_l_sohle': 0.2,
       'unterschenkel_l_gamasche': 0.5, 'hals_gugel': 0.35, '_hose_l': 0.4, 'rumpf_gugel_kapuze': 0.4,
       'rumpf_koechergurt': 0.4, 'becken_guertel': 0.4, 'unterarm_l_armschutz': 0.5, 'oberarm_l_aermel': 0.6,
       'oberarm_r_aermel': 0.6, 'unterarm_l_aermel': 0.6, 'unterarm_r_aermel': 0.6, 'unterschenkel_l_gamasche_schnur': 0.5,
       'rumpf_wappenrock_vorn': 0.4, 'rumpf_wappenrock_hinten': 0.35, 'becken_gambeson': 0.45, 'rumpf_lederbrust': 0.5,
       'rumpf_brustplatte': 0.5, 'kopf_helm': 0.6, 'becken_kette_vorn': 0.6, 'becken_kette_hinten': 0.6,
       'rumpf_aketon': 0.3, 'unterschenkel_l_stiefel': 0.45, 'fuss_l_stiefel': 0.5, 'rumpf_gambeson': 0.6}
for i, l in enumerate(lib.out):
    nm = l.split(' = ', 1)[0]
    if nm in DEZ:
        k = l.rfind(' | smooth(')
        if k < 0: k = l.rfind(' | mat(')
        if k < 0: lib.out[i] = l + ' | decimate(ratio=%.2f)' % DEZ[nm]
        else: lib.out[i] = l[:k] + ' | decimate(ratio=%.2f)' % DEZ[nm] + l[k:]
