# Sandbox Academy

Przeglądarkowa gra do nauki [Docker Sandboxes](https://docs.docker.com/ai/sandboxes/) (`sbx`): izolowanych microVM dla agentów AI. Dostępna po **polsku i angielsku** (przełącznik PL/EN w nagłówku; domyślnie język przeglądarki).

> **English:** a browser game for learning Docker Sandboxes (`sbx`), available in Polish and English. Switch the language with PL/EN in the header; the default follows your browser. Play online: https://zrafal86.github.io/docker-sandboxes/

## Uruchomienie

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # testy symulatora, treści i renderowania
npm run build    # dist/index.html — jeden samodzielny plik
```

Wersja online: https://zrafal86.github.io/docker-sandboxes/ (deploy przez GitHub Actions po każdym pushu na `main`).

## Co jest w środku

| Moduł | Opis |
|---|---|
| Kampania (9 rozdziałów) | Lekcja → misja w symulowanym terminalu → quiz (próg 80%) → układanka. Rozdziały odblokowują się po kolei. |
| Misje | Symulator `sbx` z modelem stanu: sandboxy, tryby workspace, polityki sieciowe, sekrety, proxy z sentinelem, demon. Silnik ocenia stan końcowy, więc liczy się każda poprawna droga. Każda misja ma 3 podpowiedzi. |
| Quiz i fiszki | Około 70 pytań (wybór, wielokrotny wybór, prawda/fałsz, uzupełnij komendę) z wyjaśnieniem i linkiem do dokumentacji. Błędne odpowiedzi trafiają do powtórek w systemie Leitnera (5 pudełek). |
| Security Defender | Incydenty bezpieczeństwa: wybierasz ryzyko i obronę, masz 3 życia. |
| Układanki | Przepływ żądania z sentinelem, strefy host / microVM / zewnątrz, cykl życia, eskalacja przy awarii. |
| Egzamin | 30 losowych pytań w 20 minut, wynik w podziale na rozdziały. |
| Postępy | XP, poziomy, odznaki, opanowanie tematów, najsłabszy obszar. |

Postęp zapisuje się w `localStorage` przeglądarki.

## Struktura

- [src/engine/sbxSim.ts](src/engine/sbxSim.ts): symulator CLI `sbx` (parser i komendy)
- [src/engine/network.ts](src/engine/network.ts): dopasowanie wzorców hostów, presety, deny > allow
- [src/engine/progress.ts](src/engine/progress.ts): postęp, SRS, odznaki
- [src/content/](src/content/): cała treść po polsku (lekcje, misje, quiz, defender, układanki). Każdy element ma URL źródła.
- [src/content/en/](src/content/en/): wersja angielska. Misje mają tu tylko teksty, a logika zostaje w jednym miejscu.
- [src/i18n/](src/i18n/): wybór języka; teksty interfejsu są pisane w kodzie jako `L('polski', 'English')`
- [tests/i18n.test.ts](tests/i18n.test.ts): sprawdza, że wersja angielska ma te same ID, odpowiedzi i liczby opcji co polska
- [tests/content.test.ts](tests/content.test.ts): sprawdza m.in., że referencyjne rozwiązanie każdej misji spełnia wszystkie jej cele

## Zastrzeżenie

Terminal to **symulacja** zbudowana na podstawie publicznej dokumentacji (grudzień 2026). Komunikaty, lista hostów presetu `balanced` i część zachowań są uproszczone. Przed użyciem w praktyce sprawdzaj szczegóły w [dokumentacji](https://docs.docker.com/ai/sandboxes/) i w `sbx --help`.
