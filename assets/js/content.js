/* All the quiz content. Edit questions here: each round is one block.

   Typed answers are marked against "a". Capitals, typos and US spelling are forgiven already.
   Add accept: ["Other answer"] for a different right answer, and not: ["Wrong one"] for a
   wrong answer that looks too much like the right one. */
window.QUIZ = {
  title: "Christmas Quiz 2027",
  eyebrow: "Live from the surgical department",
  tagline: "Seven rounds of game-show nonsense, with more bowel than anyone asked for.",

  rounds: [
    {
      id: "r1", theme: "rapid", show: "The Chase", name: "Cash Builder", kind: "paper",
      scoring: "1 point each",
      blurb: "Ten quick questions. Answer like it’s the morning ward round: fast, and with total confidence.",
      notes: "Read at Chaser speed, about 10 seconds each. Answers come all together at the end of the round.",
      timer: 10,
      questions: [
        { q: "In “The Twelve Days of Christmas”, how many lords are a-leaping?", a: "Ten", x: "The drummers drumming are twelve." },
        { q: "Which Christmas vegetable is named after a Belgian city?", a: "Brussels sprouts", accept: ["Sprouts", "Brussels"], x: "Lead sponsor of Boxing Day flatus." },
        { q: "What’s the medical term for a rumbling tummy?", a: "Borborygmi", accept: ["Borborygmus"], x: "Accept borborygmus." },
        { q: "What is a male turkey called?", a: "A tom", accept: ["Gobbler", "Stag", "Tom turkey"], x: "Accept gobbler or stag." },
        { q: "What is Scrooge’s first name?", a: "Ebenezer", x: "Bah, humbug." },
        { q: "Which is the only bone in the body that doesn’t articulate with another bone?", a: "The hyoid", accept: ["Hyoid bone"], not: ["Thyroid"], x: "Held up by muscles and good intentions." },
        { q: "In Home Alone, which city is Kevin’s family flying to when they leave him behind?", a: "Paris", accept: ["Paris France"], x: "Head count: one short." },
        { q: "Which YouTube couple scored five Christmas number ones in a row, mostly about sausage rolls?", a: "LadBaby", accept: ["Mark and Roxanne Hoyle", "Mark Hoyle"], x: "2018 to 2022, mostly about sausage rolls." },
        { q: "According to the Bible, how many wise men visited the baby Jesus?", a: "It doesn’t say", accept: ["Does not say", "Didn’t say", "Never says", "Not say", "Not stated", "Isn’t stated", "Not specified", "Isn’t specified", "Doesn’t specify", "Unspecified", "Not mentioned", "Doesn’t mention", "Unknown", "Not known", "Nobody knows", "No one knows", "We don’t know", "Not given", "No number", "Trick question"], x: "Matthew lists three gifts but never says how many men. Give the point for “trick question”." },
        { q: "Which gas makes up most of the average fart?", a: "Nitrogen", accept: ["N2"], not: ["Hydrogen", "Oxygen"], x: "It’s mostly swallowed air, though methane gets the blame." }
      ]
    },

    {
      id: "r2", theme: "smash", show: "House of Games", name: "Answer Smash", kind: "buzz",
      scoring: "2 points a smash, 1 for half",
      points: 2, half: 1, timer: 20,
      blurb: "One picture, one written clue. Work out both answers, then smash them together where they overlap.",
      example: { pic: { img: "pics/christmas-tree.svg" }, clue: "A wooden den up in the branches", a: "CHRISTMAS TREEHOUSE" },
      notes: "Overlap can be by sound as well as spelling. Be generous with spelling, strict with the smash.",
      /* Each smash has two clues. "pic" swaps one of them for a picture: on: 1 for the first, on: 2 for the second.
         The written version stays as a backup in case the picture won't load. "key" is the name used when you
         load your own photo on the setup page. */
      smashes: [
        { c1: "Bearded intruder who comes down your chimney on 24 December", c2: "The surgical join between two ends of bowel", pic: { on: 1, key: "santa", name: "Santa", img: "pics/santa.svg" }, parts: "Santa + Anastomosis", a: "SANTANASTOMOSIS", line: "Low leak rate, high chimney rate." },
        { c1: "The bird you’ll still be eating in sandwiches on 3 January", c2: "What patients call laparoscopic surgery", pic: { on: 1, key: "turkey", name: "Turkey", img: "pics/turkey.svg" }, parts: "Turkey + Keyhole surgery", a: "TURKEYHOLE SURGERY", line: "Three ports and a stuffing hole." },
        { c1: "Monty the ___: star of the 2014 John Lewis Christmas advert", c2: "The commonest type of groin hernia", pic: { on: 1, key: "penguin", name: "Penguin", img: "pics/penguin.svg" }, parts: "Penguin + Inguinal hernia", a: "PENGUINAL HERNIA", line: "Repaired with a small mesh and a fish finger." },
        { c1: "Diathermy where current flows only between the forceps tips", c2: "2004 Christmas train film starring several Tom Hankses", pic: { on: 1, key: "bipolar", name: "Bipolar forceps", img: "pics/bipolar-forceps.svg" }, parts: "Bipolar + The Polar Express", a: "THE BIPOLAR EXPRESS", line: "Next stop: haemostasis." },
        { c1: "Bruce Willis film that is definitely a Christmas film. Fight me.", c2: "Sigmoid colectomy, end colostomy, rectal stump closed", pic: { on: 2, key: "hartmanns", name: "Bag of Hartmann’s", img: "pics/fluid-bag.svg" }, parts: "Die Hard + Hartmann’s", a: "DIE HARTMANN’S", line: "Yippee-ki-yay, sigmoid." },
        { c1: "Raymond Briggs hero who goes walking in the air", c2: "Anorectal ___: the test of sphincter squeeze pressure", pic: { on: 1, key: "snowman", name: "Snowman", img: "pics/snowman.svg" }, parts: "The Snowman + Manometry", a: "THE SNOWMANOMETRY", line: "Resting pressure: frozen." },
        { c1: "Flaming festive dessert, as your nan calls it: Christmas ___", c2: "The nerve that supplies the external anal sphincter", pic: { on: 1, key: "pudding", name: "Christmas pudding", img: "pics/christmas-pudding.svg" }, parts: "Christmas pud + Pudendal nerve", a: "CHRISTMAS PUDENDAL", line: "Please don’t set fire to this one." },
        { c1: "Little town where the inn was fully booked", c2: "Swollen vascular cushions. Patients call them piles.", pic: { on: 2, key: "haemorrhoids", name: "Haemorrhoids", own: true }, parts: "Bethlehem + Haemorrhoids", a: "BETHLEHAEMORRHOIDS", line: "The wise men brought gold, frankincense and a rubber ring." }
      ]
    },

    {
      id: "r3", theme: "stage", show: "Catchphrase", name: "Say What You See", kind: "buzz",
      scoring: "1 point each",
      points: 1, timer: 15,
      blurb: "Eight emoji puzzles, some festive and some anatomical. One of them is just a punctuation mark.",
      notes: "Near misses get: “It’s good, but it’s not right.”",
      puzzles: [
        { e: "🔚🎄", a: "Last Christmas", x: "Wham!, 1984. Sorry for the earworm.", how: "End + Christmas tree" },
        { e: "🛑🐎🐎🐎", a: "Stop the Cavalry", x: "Jona Lewie, 1980, and somehow a Christmas song.", how: "Stop sign + horses" },
        { e: "🥊📅", a: "Boxing Day", x: "Also known as St Stephen’s Day.", how: "Boxing glove + calendar day" },
        { e: "🦜🅿️", a: "Polyp", x: "Polly + P.", how: "Polly the parrot + P" },
        { e: ":", colon: true, a: "Colon", x: "You said what you saw.", how: "It’s literally a colon" },
        { e: "🔍", suffix: "’em", a: "Caecum", x: "“Seek ’em.”", how: "Magnifying glass: seek ’em" },
        { e: "🪑🔛", a: "Seton", x: "“Seat on.”", how: "Chair + on: seat on" },
        { e: "🚗💥", suffix: "’em", a: "Rectum", x: "“Wrecked ’em.” Rectum? Damn near killed ’em.", how: "Car crash: wrecked ’em. Deliver the old joke with full commitment." }
      ]
    },

    {
      id: "r4", theme: "telegram", show: "Only Connect", name: "Missing Vowels", kind: "buzz",
      scoring: "1 point a clue",
      points: 1,
      blurb: "Three categories, four clues each. We’ve taken out the vowels and moved the spaces.",
      notes: "Y stays in. Spelling doesn’t need to be perfect, the phrase does.",
      categories: [
        { cat: "Christmas number ones", clues: [
          { c: "MRB LBBY", a: "Mr Blobby", x: "1993" },
          { c: "BHMN RHPS DY", a: "Bohemian Rhapsody", x: "1975 and 1991" },
          { c: "KLLNG NTHN M", a: "Killing in the Name", x: "2009" },
          { c: "MRRYX MSVR YBDY", a: "Merry Xmas Everybody", x: "1973" } ] },
        { cat: "Overheard on a colorectal ward round", clues: [
          { c: "HVY PNDYR BWLS", a: "Have you opened your bowels?" },
          { c: "NYF LTS", a: "Any flatus?" },
          { c: "STHS TMWR KNG", a: "Is the stoma working?" },
          { c: "NLBYM TH", a: "Nil by mouth" } ] },
        { cat: "Eponyms from the surgical take", clues: [
          { c: "MRPH YSSGN", a: "Murphy’s sign" },
          { c: "MCB RNYSP NT", a: "McBurney’s point" },
          { c: "RVSN GSSGN", a: "Rovsing’s sign" },
          { c: "CHRC TST RD", a: "Charcot’s triad" } ] }
      ]
    },

    {
      id: "r5", theme: "theatre", show: "Mastermind", name: "Specialist Subject: The Large Bowel", kind: "paper",
      scoring: "1 point each",
      timer: 15,
      blurb: "Ten questions on the large bowel, including one about a king who died on the toilet.",
      notes: "Read each once, slowly and menacingly. If anyone interrupts: “I’ve started, so I’ll finish.”",
      questions: [
        { q: "How many taeniae coli run along the colon?", a: "Three", x: "Three ribbons of muscle." },
        { q: "Which part of the large bowel takes its name from the Latin for “blind”?", a: "Caecum", not: ["Rectum"], x: "From caecus, blind." },
        { q: "Which King of Great Britain died on the toilet in 1760?", a: "George II", x: "Kensington Palace, 25 October 1760." },
        { q: "Which French king’s 1686 anal fistula operation was so admired that courtiers reportedly asked for one too?", a: "Louis XIV", accept: ["Lewis XIV"], x: "Operated on by Charles-François Félix." },
        { q: "Which saint is patron of gardeners, Paris cab drivers and haemorrhoid sufferers?", a: "St Fiacre", accept: ["Fiachra"], x: "Busy saint." },
        { q: "On an abdominal X-ray, a sigmoid volvulus classically looks like what kind of bean?", a: "A coffee bean", accept: ["Coffee"], x: "The coffee bean sign." },
        { q: "In which city was the Bristol Stool Chart developed?", a: "Bristol", x: "Bristol Royal Infirmary. Have a free point." },
        { q: "Total mesorectal excision was pioneered by which Basingstoke surgeon?", a: "Bill Heald", accept: ["Heald", "Richard Heald", "RJ Heald"], not: ["Healy"], x: "First described in 1982. The “holy plane”." },
        { q: "What’s the term for a constant urge to open your bowels, even when there’s nothing there?", a: "Tenesmus", not: ["Tetanus"], x: "" },
        { q: "Acute colonic pseudo-obstruction is named after which surgeon?", a: "Ogilvie", accept: ["Ogilvie’s syndrome", "Heneage Ogilvie"], x: "Sir Heneage Ogilvie, 1948." }
      ]
    },

    {
      id: "r6", theme: "chalk", show: "Pointless", name: "The Room Is the 100", kind: "paper",
      scoring: "3 if no other team has it, 1 if shared, 0 if wrong",
      timer: 30,
      blurb: "Each team writes one correct answer. The fewer teams that match you, the better.",
      notes: "Go round the room: each team reads its answer. Tally, reveal the list, then enter scores (3 unique, 1 shared, 0 wrong).",
      typeNotes: "The phones do the sums: 3 if nobody else has it, 1 if shared, 0 if wrong. Press W after the reveal to show what everyone wrote.",
      lists: [
        { q: "Name any of Santa’s reindeer", answers: ["Dasher", "Dancer", "Prancer", "Vixen", "Comet", "Cupid", "Donner", "Blitzen", "Rudolph"], accept: { Donner: ["Donder", "Dunder"], Blitzen: ["Blixem"], Rudolph: ["Rudolf"] }, not: ["Olive"], note: "Accept Donder or Dunder. Not accepted: Olive, the other reindeer." },
        { q: "Name a part of the large intestine", answers: ["Caecum", "Appendix", "Ascending colon", "Hepatic flexure", "Transverse colon", "Splenic flexure", "Descending colon", "Sigmoid colon", "Rectum", "Anal canal"], also: ["Rectosigmoid junction"],
          accept: { "Ascending colon": ["Ascending"], "Hepatic flexure": ["Right colic flexure"], "Transverse colon": ["Transverse"], "Splenic flexure": ["Left colic flexure"], "Descending colon": ["Descending"], "Sigmoid colon": ["Sigmoid"], "Anal canal": ["Anus"], "Rectosigmoid junction": ["Rectosigmoid"] }, note: "Rectosigmoid junction: accept, you pedant. Anything from the small bowel: 0 points." }
      ]
    },

    /* ---------- Draft rounds ----------
       These are switched off. Fill one in, then delete its "draft: true," to put it in the quiz.
       Load the face merges on the setup page, using the "key" names here. They stay on the quiz laptop.
       Sounds go in the sounds folder. */
    {
      id: "r8", draft: true, theme: "booth", show: "Face Merge", name: "Who’s in the mix?", prompt: "Who’s in the mix?", kind: "buzz",
      scoring: "2 points for both names, 1 for one", points: 2, half: 1, timer: 20,
      blurb: "Two faces have been blended into one. Name both people.",
      notes: "Give half marks (H) for one name.",
      pictures: [
        { key: "merge-1", img: "", a: "First person + Second person", x: "" }
      ]
    },

    {
      id: "r9", draft: true, theme: "bubble", show: "Who Says That?", name: "Phrases you hear every day", prompt: "Who says that?", kind: "buzz",
      scoring: "1 point each", points: 1, timer: 15,
      blurb: "You’ll have heard every one of these in the department this week. Who says it?",
      notes: "",
      phrases: [
        { p: "The phrase goes here", a: "Who says it", x: "" }
      ]
    },

    {
      id: "r10", draft: true, theme: "scrubs", show: "Name That Noise", name: "Sounds of the operating theatre", prompt: "What’s that noise?", kind: "buzz",
      scoring: "1 point each", points: 1, timer: 20,
      blurb: "Every one of these was recorded in theatre. Name the noise.",
      notes: "Each sound plays by itself. Press A, or Play sound on the remote, to hear it again.",
      sounds: [
        { audio: "sounds/noise-1.mp3", a: "What it is", x: "", img: "" }
      ]
    },

    {
      id: "r7", theme: "tiles", show: "Countdown", name: "Conundrum", kind: "buzz",
      scoring: "2 points each",
      points: 2, timer: 30,
      blurb: "Unscramble nine letters into a festive or surgical word. You’ve got 30 seconds.",
      notes: "The clock starts by itself. First buzz stops it; a wrong answer starts it again.",
      conundrums: [
        { s: "STOLETIME", a: "MISTLETOE", hint: "Festive" },
        { s: "OILYMOTES", a: "ILEOSTOMY", hint: "Surgical", line: "Oily motes is also a fair description of the output." },
        { s: "COMETCLOY", a: "COLECTOMY", hint: "Surgical, despite starting with a reindeer" }
      ]
    }
  ],

  tiebreak: {
    q: "Across all twelve verses of “The Twelve Days of Christmas”, how many gifts does my true love send me in total?",
    a: "364",
    x: "One for nearly every day of the year, and 184 of them are birds.",
    notes: "Only if needed. Tied teams each give a number; closest wins. 12+22+30+36+40+42+42+40+36+30+22+12 = 364."
  },

  spares: [
    { kind: "Answer Smash", q: "The duo behind “Last Christmas” (exclamation mark compulsory) + benign, disorganised overgrowth, like a Peutz–Jeghers polyp", a: "WHAMARTOMA!" },
    { kind: "Answer Smash", q: "Gift of the Magi that isn’t gold or myrrh + plant-based stimulant laxative", a: "FRANKINSENNA" },
    { kind: "Answer Smash", q: "Commonest cause of biliary colic + German fruit loaf with a marzipan middle", a: "GALLSTOLLEN" },
    { kind: "Answer Smash", q: "Sparkly tree garland + technique for placing a central line over a guidewire", a: "TINSELDINGER" },
    { kind: "Answer Smash", q: "Berry in the sauce next to the turkey + saccular aneurysm of the circle of Willis", a: "CRANBERRY ANEURYSM" },
    { kind: "Catchphrase", q: "📚📚📚", a: "PILES" },
    { kind: "Conundrum", q: "COPYNODES", a: "ENDOSCOPY" },
    { kind: "Tiebreaker", q: "In which year was the Bristol Stool Chart first published?", a: "1997 (closest wins)" }
  ],

  finale: { title: "Merry Christmas", line: "Bowels open, spirits high.", joke: "Here’s what you could have won: a speedboat. The budget got cut, so have a mince pie." }
};
