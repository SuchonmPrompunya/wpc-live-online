# WPC Live (online)

Live pickleball scoring for the WPC Hong Kong stream: the referee scores on a phone, the scoreboard and stinger
update in OBS. Pages are hosted on GitHub Pages; the live score is shared through Firebase. A password is needed to
see or change anything.

| Page | For |
|---|---|
| `names.html` | Operator: players, division, new match, show/hide the board, stinger |
| `ref.html` | Referee's phone |
| `scoreboard.html?k=…` | OBS Browser Source, 1920×1080 |
| `stinger.html?live&k=…` | OBS Browser Source, 1920×1080 |
| `design.html` | Scoreboard look: position, sizes, colours |

Built from the private `wpc-live` repo (`publish-online.sh`); edit there, not here.
