# Christmas Quiz 2027

Our department Christmas quiz: seven game-show rounds, run from a laptop on the projector, with teams buzzing in on their phones.

## On the night

1. Open `host.html` on the laptop that's plugged into the projector, before the projector is switched on.
2. Choose the number of teams, then scan the quizmaster remote QR code with your own phone. Keep that one to yourself.
3. Click **Open the lobby**. Teams scan the QR code on the big screen and type a team name. Only one phone per team needs to join.
4. Use the remote, a presentation clicker or the arrow keys to move through the quiz.

Keyboard shortcuts on the quiz screen: → or Space for next, ← for back, B for buzzers, C / H / X for correct / half / wrong, T for the clock, W for what everyone wrote, P for scores, S for the scoreboard, Q for the join code, F for full screen.

If the Wi-Fi gives up, open the settings (⚙), turn buzzers off and set written rounds to paper. Every round then works on paper.

## Typing rounds

In The Chase, Mastermind and Pointless, teams type their answers on the team phone. Answers save as they type, and they can change them until the answers go up. Marking happens when each answer is revealed, and the points go straight on the scoreboard.

- Capitals, punctuation, typos and US spelling are all forgiven. Numbers have to be right: "George III" won't pass for "George II".
- Your remote shows what each team typed, with a ✓ or ✗. Tap it to change the mark, before or after the reveal. A yellow outline means it was a close call.
- Press W on the quiz screen after a reveal to show the room what everyone wrote.
- Teams without a phone still need their points adding in Scores.
- If you'd rather use paper, change "Written rounds" on the setup page.

## Buzzer sounds

There are 20 sounds in `assets/js/buzzers.js`. Each team is given a different one when it joins and can swap it in the lobby. You can hear them all from the setup page.

The sound plays on the quiz screen and on the phone of the team that buzzed. To use the screen alone, choose "Screen only" on the setup page or in the settings. Browsers block sound until someone clicks the page, so if a red "The sound is off" button appears on the quiz screen, click it.

## Changing questions

All the questions, answers and jokes are in `assets/js/content.js`.

If a question has more than one right answer, add the others like this: `accept: ["Gobbler", "Stag"]`. If a wrong answer looks too much like the right one, block it: `not: ["Thyroid"]`.

## Picture clues and private photos

Every Answer Smash has one picture and one written clue. The drawings are in the `pics` folder.

To use your own photo, click its picture on the setup page. The photo is kept in that browser on that computer and is never uploaded, so load photos on the laptop you'll use on the night. **This website and its files are public: don't put photos of patients or colleagues in the `pics` folder.** The haemorrhoids question has no built-in picture. Until you add one, it shows a written clue.

## Adding the extra rounds (face merges, phrases, theatre noises)

Three more rounds are already in `assets/js/content.js`, switched off. Each one has a `draft: true,` line. Delete that line and the round goes into the quiz, before Countdown.

- **Face Merge**: add one line per picture, each with its own key, then load the photos on the setup page:
  `{ key: "merge-1", img: "", a: "First person + Second person", x: "" },`
  Teams get 2 points for both names. Press H to give 1 point for one name.
- **Who Says That?**: one line per phrase:
  `{ p: "The phrase", a: "Who says it", x: "an optional extra line" },`
- **Name That Noise**: put the clips in a `sounds` folder (mp3 is safest), then add one line per clip:
  `{ audio: "sounds/noise-1.mp3", a: "What it is", x: "", img: "" },`
  Each clip plays as soon as its slide appears and stops when someone buzzes. Press A, or "Play sound" on the remote, to hear it again. Put a picture path in `img` if you want one shown with the answer. Plug the laptop into the room speakers.

Each round adds about 5 minutes.

## Credits

Fonts are bundled under the SIL Open Font License: Fredoka, Nunito Sans, Space Grotesk, Bungee, Special Elite, Playfair Display and Kalam, plus a condensed cut of Jost for the Countdown round. Countdown uses Futura Condensed instead if the laptop has it. The buzzers use MQTT.js (MIT) over a free public MQTT server, and the QR codes come from qrcode-generator (MIT). The Santa, turkey, penguin, snowman and Christmas tree pictures are from Google's Noto Emoji (Apache License 2.0).
