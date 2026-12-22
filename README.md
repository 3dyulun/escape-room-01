# Cava 酒窖大逃脫

[![make.fun bounty](https://make.fun/badge/best-escape-room-game-20261221-1600.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)
[![rank](https://make.fun/badge/best-escape-room-game-20261221-1600/3dyulun/escape-room-01/rank.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)
[![reward](https://make.fun/badge/best-escape-room-game-20261221-1600/3dyulun/escape-room-01/reward.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)

A sake-cellar escape room in one warm frame. After midnight the cellar
door locks itself and Cava the tabby hides the exit key somewhere among
the bottles. The tuxedo cat girl and the shark in kimono have to open
three locks to get out, and every lock stays visible on screen the
whole time.

First, search the bottle rack for the brass key, following the paw
prints and the soft glow. Second, read the code hidden in plain sight
on three big sake labels and punch it into the chunky keypad. Third,
light four red lanterns in the paw-print order shown on the wall, with
a replay any time you need it. The inventory bar tracks the key, the
code and the lantern flames, the hint button always works for a small
score cost, and there is no fail state, so finishing always pays.
About three to four minutes a run, with timer, hints, stars and score
on the win screen.

## Controls

Click or tap bottles, keypad keys and lanterns. Number keys type the
code, backspace clears, H asks for a hint, P pauses, M toggles sound,
R restarts.

## Run

Serve the game folder with any static server, or from the repository root:

    node serve.ts

Then open http://localhost:8080. No build step and no network requests.

V2 polish: bigger click targets, clearer step-by-step objective and mascot speech bubble, key glow after two clicks, idle hint pulse sooner, larger label numbers and lantern order badges, richer cellar detail, gentler hint cost and star thresholds. Same three locks, no harder.

V3 polish: even bigger lanterns, keypad and hint button, key glow after one click, idle hints sooner, larger label numbers and order badges, mascot speech naming the next lantern, denser cellar with paw trail and drifting dust, more confetti and gentler scoring. Same three locks, no harder.
