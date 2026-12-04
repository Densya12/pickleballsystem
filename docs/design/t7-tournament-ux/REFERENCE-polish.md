# Pilaball UI/UX polish bago ang Kapatid Cup

Dec 4, 2026 · @Kenji

Mga mungkahi para maging malinaw at madaling gamitin ang app bago ang tournament. Batay ito sa pagbasa ng kasalukuyang code at sa mga feedback mo, hindi pa sa hands-on na audit; kukumpirmahin ito ng QA ni Codex at ng T7 audit ni Claude Code.

## Priority at a glance

Ang pinakamahalaga bago ang tourna: isang malinaw na tournament home na nagsasabi kung nasaang yugto na at ano ang susunod, isang live desk na hinati sa tabs, at isang simpleng scorer screen. Lahat ay UI lang; walang database change.

| # | Mungkahi | Para kanino | Bakit | Priority |
| --- | --- | --- | --- | --- |
| T1 | Tournament home: yugto at "Susunod na gagawin" | Desk | Ngayon, magkakaparehong button lang ang laman; walang nagsasabi kung ano ang susunod | Bago ang tourna |
| T2 | Hatiin ang live desk sa tabs: Courts, Arrivals, Standings, Setup | Desk | Iisang mahabang page ngayon ang settings, arrivals, scorers, courts at audit | Bago ang tourna |
| T3 | Courts tab: isang card bawat court, may "Tawagin" sa bakanteng court | Desk | Ito ang pinakamadalas gawin sa araw ng event | Bago ang tourna |
| T4 | Arrivals: search, malaking toggle, "28 sa 32 dumating" | Desk | Mabilis na check-in sa pasukan | Bago ang tourna |
| T5 | Scorer screen: isang court, isang laro, malalaking +1 | Scorer | Ginagamit habang nakatayo sa gilid ng court | Bago ang tourna |
| T6 | Iisang sync status: Saved, Sending, Offline, Conflict | Desk, scorer | Malinaw kung na-save ang iskor | Bago ang tourna |
| T7 | Standings at bracket: tabs bawat pool, malinaw na "Kumpirmahin ang qualifiers" | Desk | Mahalagang hakbang na hindi dapat magkamali | Bago ang tourna |
| T8 | Public board: tabs Courts, Pools, Bracket; TV mode na kusang umiikot | Manonood | Unang makikita ng publiko | Bago ang tourna |
| C1 | Ayusin ang mga salita (tingnan ang "Mga salita") | Lahat | Teknikal at nakakalito ang ilang label | Bago ang tourna |
| A | Neutral na skeleton loading | Lahat | Hindi kumikislap ang laman na wala naman | Bago ang tourna |
| B | Sticky na top bar | Lahat | Laging abot ang Back | Bago ang tourna |
| C | "Saved" sa ibaba, error sa tabi ng field, sticky na Save | Lahat | Kita ang resulta ng Save | Bago ang tourna |
| D | Tanggapin ang +63 sa phone number | Organizer | Iwas error sa tamang numero | Kung kaya |
| E | Mas malinis na More sheet (open play) | Organizer | Polish ng open play | Kung kaya |

**Mula sa QA ni Codex (2026-12-04):** walang P0 o P1. Pumasa ang lint, typecheck, build, 754 unit test, 1,951 database assertion, 112 browser test at 5 rehearsal test. Isasama sa T7 ang mga nakita niya:

| Finding | Severity | Saan sa planong ito |
| --- | --- | --- |
| Mahabang pangalan ng team = pahigang scroll sa desk | P2 | T3 Courts (putulin o i-wrap ang pangalan, hindi ang page) |
| Lumalabas ang scorer bilang ID, hindi pangalan o email | P2 | T2 Setup at T3 ("Scorer: Ana") |
| Lumalampas ang text ng correction button sa 320px | P3 | T5 at C1 ("Itama ang resulta") |
| "1 entries" | P3 | C1 ("1 team") |
| Naka-hardcode na ₱300 sa Arrival check-in (nakita sa code, hindi sa QA) | P2 | C1 |

Kailangan pa ng totoong check sa venue: phone, naka-print na QR, TV at HDMI, at internet.

## Bagong ayos ng tournament mode

&#91;embedded content: Bagong ayos ng tournament mode · 1 home, 4 na bahagi\]

Lahat ay nagsisimula sa tournament home, na laging nagsasabi kung nasaang yugto at ano ang susunod. Ang live desk ang pinakamadalas gamitin sa araw ng event, kaya ito ang may sariling tabs. Ang scorer ay may sariling link at screen, at nakikita lang niya ang court na naka-assign sa kanya.

## Screen by screen

### T1. Tournament home

**Ngayon:** apat na magkakaparehong outline button (Pool draw, Public board, Tournament desk, Standings) at ang roster sa ilalim. Walang nagsasabi kung nasaang yugto na ang tournament o ano ang susunod na gagawin.

**Mungkahi:**

- **Stage stepper sa itaas:** Teams → Draw → Pool play → Knockout → Results. Naka-highlight ang kasalukuyan, may check ang tapos na.
- **Isang "Susunod" card**, isang primary button lang. Halimbawa: "Kulang pa ng 4 na team. Magdagdag ng team" → "Handa na ang 32 team. I-preview ang draw" → "Pool play: 12 sa 48 tapos. Buksan ang desk" → "Tapos na ang pool play. Kumpirmahin ang qualifiers."
- **Maliit na buod:** petsa, court, ilang team, ilang laro ang tapos.
- **Ang ibang bahagi bilang listahan ng row** (hindi malalaking button): Teams, Draw, Rules, Scorers, Public board. Bawat row may status sa kanan (hal. "32 team", "Naka-lock", "Hindi pa published").

### T2 at T3. Live desk at Courts

**Ngayon:** iisang mahabang page ang desk: event settings, arrivals, scorers, courts at calls, pending actions, correction at ang score audit.

**Mungkahi:**

- **Tabs sa ibaba sa phone** (sidebar sa laptop): **Courts** (default) · **Arrivals** · **Standings** · **Setup**. Kapareho ito ng ayos ng open play, kaya pamilyar na.
- **Courts tab:** isang card bawat court, malinaw ang status: Bakante, Tinawag, Naglalaro, Tapos.
  - **Bakanteng court:** ipakita ang mungkahing susunod na laro ("Brgy. A vs Brgy. B · Pool C, Round 2") at isang malaking **Tawagin**. May maliit na "Iba pang laro" kung gusto ng desk pumili ng iba.
  - **Hindi pa pwedeng tawagin:** sabihin kung bakit, sa simpleng salita: "Hindi pa dumarating ang Brgy. B" o "Nagpapahinga pa ang Brgy. A, 4 na minuto."
  - **Tinawag:** may "Basahin nang malakas" at "Simulan ang laro."
  - **Naglalaro:** kasalukuyang iskor at game, kung sino ang scorer.
- **Setup tab:** dito ilipat ang scoring rules, scorers, public board at ang score audit. Hindi ito kailangan sa bawat minuto ng event.

### T4. Arrivals

- **Search sa itaas** at counter na "28 sa 32 dumating."
- **Isang malaking toggle bawat team**, naka-grupo ayon sa pool.
- **Filter na "Hindi pa dumarating"** para mabilis makita ang kulang.
- **Undo** pagkatapos mag-tap, para sa maling pindot.

### T5. Scorer screen

**Ngayon:** parehong desk component ang ginagamit ng scorer at ng admin, kaya malamang na maraming pang-desk na impormasyon ang nakikita ng scorer (rules, audit). Kukumpirmahin ito sa audit.

**Mungkahi:**

- **Isang court, isang laro.** Sa itaas: "Court 2 · Pool C" at ang game ("Game 1 ng 3").
- **Dalawang malaking button**, isa bawat team, na may pangalan at iskor. Isang tap = +1.
- **Malinaw na Undo** sa halip na "Correct −1 point."
- **Kusang lilipat sa susunod na game** kapag may nanalo, may maikling kumpirmasyon.
- **Tapusin ang laro:** buod ng mga iskor at isang kumpirmasyon.
- **Gumagana nang landscape**, para hawak nang pahiga sa gilid ng court.
- Ang correction at audit ay sa desk lang.

### T6. Iisang sync status

Isang maliit na status sa itaas ng desk at ng scorer screen, kapareho saanman:

| Status | Itsura | Ibig sabihin |
| --- | --- | --- |
| Saved | Berdeng tuldok | Naka-save na sa server |
| Sending | Umiikot | Ipinapadala pa |
| Offline · 3 naghihintay | Dilaw | Naka-save sa phone, ipapadala pagbalik ng signal |
| Conflict | Pula, may button | May ibang nagbago; i-review bago magpatuloy |

### T7. Standings at knockout

- **Tabs bawat pool** (A hanggang H), may marka sa top 2 na aabante.
- **Malinaw na hakbang:** "Tapos na ang pool play → Suriin ang qualifiers → Kumpirmahin" bago mabuo ang bracket.
- **Bracket na nakikita**, hindi listahan: Round of 16 hanggang Championship, pwedeng i-scroll pahiga sa phone.
- **Ang director decisions** (no-show, withdrawal, retirement) ay nasa isang "Exceptions" entry, hindi nakakalat.

### T8. Public board

- **Tabs:** Courts · Pools · Bracket.
- **TV mode:** malalaking titik, kusang umiikot sa tatlong view, nakikita ang QR sa sulok.
- **Sa management screen:** malaking QR, "Kopyahin ang link", "Buksan sa TV", at isang preview ng nakikita ng publiko bago i-publish.

## Mga salita na aayusin

Maraming label ang galing sa wika ng developer. Ang mga ito ang nakita ko sa code:

| Ngayon | Mungkahi | Bakit |
| --- | --- | --- |
| "Arrival only. Registration and ₱300 payment are handled outside the app." | "Pagdating lang ito. Sa labas ng app ang registration." | **Bug:** naka-hardcode ang ₱300, pero walang bayad ang Kapatid Cup |
| "Minimum rest (seconds)" | "Pahinga bago ang susunod na laro" na may pilian: 5, 10, 15 minuto | Walang nag-iisip ng pahinga sa segundo |
| "Provisional sample: best of three to 11, win by two…" | Presets: "Isang game hanggang 11", "Best of 3 hanggang 11", "Isang game hanggang 15", at "Iba pa" | Mas mabilis pumili kaysa mag-type ng apat na numero |
| "fixtures" | "laro" o "matches" | Hindi ito ginagamit sa pickleball sa atin |
| "Private draft" | "Draft" at ang stage stepper | Admin lang naman ang nakakakita |
| "Correct −1 point" | "Undo" | Mas pamilyar |
| "This request ID was already used for another action." | "Na-save na ito. I-refresh para makita ang pinakabago." | Teknikal na error na hindi maiintindihan ng desk |
| "Finalize match and release court" | "Tapusin ang laro" | Mas maikli; ang pagpapalaya ng court ay kusang nangyayari |
| Halo-halong "entry", "team", "barangay" | Isang salita: "team" | Pare-pareho saanman |

Kailangang i-check ang Taglish na bersyon ng bawat isa. Halimbawa, "Event operations" pa rin ito sa Taglish.

## App-wide polish

Isang beses lang gagawin ang mga ito, sa mga shared component, kaya gagamitin din sila ng tournament screens. Kaya dapat silang unahin bago ang mga tournament screen.

### A. Loading skeleton

- Ipakita lang ang siguradong nandoon: title, mga permanenteng button, at isang mapusyaw na listahan.
- Huwag mag-drawing ng laman na posibleng wala, gaya ng madilim na live card sa Home.
- Lalabas lang kapag mahigit 300ms ang loading.

### B. Sticky na top bar

- Laging nakikita ang Back at ang mga button sa kanan, kahit gaano kalayo ang scroll.
- Kapag lumampas na ang malaking title, lalabas ang maliit na title sa gitna ng bar.
- May manipis na linya sa ilalim ng bar, pero lalabas lang kapag nag-scroll na.

### C. Save feedback

- **Success:** maikling "Saved" toast sa ibaba, at saglit na "Saved ✓" sa button.
- **Maling field:** error sa tabi ng field, at kusang mag-i-scroll doon.
- **Network o ibang error:** sa itaas mismo ng Save button.
- **Sticky na Save** sa mahahabang form: Club settings, Payments, member edit, at tournament Setup.

### D. Phone number

- Tanggapin ang `0917 123 4567`, `+63 917 123 4567`, `639171234567` at `9171234567`, at i-save lahat bilang `09171234567`.
- Number keypad at kusang spacing habang nagta-type.
- Walang database change; pareho pa rin ang naka-save na format.

### E. More sheet (kung kaya ng oras)

Ang mas malinis na More sheet ng open play (D37), ayon sa design sa UI canvas v11.

### Pagkatapos na ng tourna

Pagpili ng payment method sa check-in, optional na GCash reference, pag-edit ng session details, game timer, at locked partners. May database change o bagong feature ang mga ito, kaya hindi isasabay sa paghahanda sa event.

## Mga desisyon para kay Kenji

- [ ] **Desk tabs:** Courts · Arrivals · Standings · Setup. Tama ba ang apat, o may kulang?
- [ ] **Pagtawag:** isang mungkahing laro bawat bakanteng court, may "Iba pang laro." O gusto mo bang pumili palagi ang desk mula sa listahan?
- [ ] **Scorer screen:** isang tap = +1, may Undo. Okay ba, o kailangan ng side-out scoring (serve tracking)? Sa ngayon, hindi automatic ang serve.
- [ ] **Pahinga:** presets na 5, 10 at 15 minuto. Ano ang patakaran ng Kapatid Cup?
- [ ] **Scoring presets:** alin ang gagamitin ng Kapatid Cup? (Hinihintay pa ang sagot ni Konsi.)
- [ ] **TV mode:** kusang umiikot ba sa Courts, Pools at Bracket, o isang view lang na pinipili ng desk?
- [ ] **A hanggang D:** aprubado bilang unang gagawin. E kung kaya ng oras.

## Susunod na hakbang

1. Hintayin ang QA report ni Codex at idagdag ang mga nakita niya rito.
2. I-check ang mga desisyon sa itaas.
3. Ibigay kay Claude Code ang T7 prompt kasama ang dokumentong ito. Kukumpirmahin niya ito sa hands-on na audit, gagawa ng prototype, at hihintayin ang approval bago mag-implement.
4. Implementation: A hanggang D muna, saka ang tournament screens (T1 hanggang T8).
