// ==== thornswood needs: hunger, thirst and exhaustion ====
/*
  ============================================================================
  HUNGER, THIRST AND EXHAUSTION, AND THE NUMBERS ARE INVENTED ON PURPOSE.

  Blade Da Razor, 22 September, in the Proffesions/Classes forum, "a mix of
  mine and patrick's pitch for the system":

    Hunger   standard, different foods replenish different amounts, the meter
             deteriorates over time, and low hunger gives negative effects to
             movement, attacks, mana and blocking.
    Thirst   standard but depletes twice as fast. Ale fills it faster and has
             negative effects. Low thirst hits mana and movement.
    Exhaust  "standard, takes hours to completely deplete... it would be over 3
             times larger than the hunger meter. (3 meals get it? Lol)". Rest
             by sitting, at a campfire, or at an inn, which is faster; lying in
             a bed at an inn or your home WHEN YOU LOG OUT gives a bonus when
             you come back. Low exhaustion has negative effects to everything
             including your ability to craft. Working your skilled profession
             drains it faster, and a higher rank drains it slower.

  Grim Reefer added the bard, and Patrick said yes to it: somebody playing
  music in an inn makes everyone there recover faster. "It would encourage
  people to hang out at taverns." Patrick: "I like that Idea too!"

  Patrick, 22 September: "I want for the exhaustion to be able to actually
  sleep in beds and stuff", and then, asked for the balance: "you csn invent
  the balance and we an go form there".

  SO EVERY NUMBER BELOW IS MINE AND NONE OF IT IS MEASURED. That is the point
  of this block existing before it is right: there is nothing to argue with
  until there is something to play. They are gathered in NEEDS so one table is
  the whole of the balance, and moving a number here is the whole of a change.

  WHAT IS DELIBERATELY NOT HERE. No death, no collapse, no forced sleep.
  Nothing in this block can kill anybody or take a turn away from them, and an
  empty meter is a person who is worse at things rather than a person who
  stops playing. A roleplay server people leave running while they talk is the
  wrong place for a meter that punishes being idle, and this is the first
  version of something nobody has felt yet.
  ============================================================================
*/
(function () {
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;

  function nlog() {
    var a = ['[thornswood needs]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { console.log(a.join(' ')); } catch (e) { }
  }

  var NEEDS_PROPERTY = 'thornswoodNeeds';
  /*
    Hunger, thirst and rest count on Main (Patrick, 20 Dec 2026, #9532: a
    drink of clean water did nothing because the meters were paused there
    since #7954). Dev keeps them paused by default; either server's
    thornswoodPauseSurvival setting overrides the default, and what staff
    chose on Staff, Rules, Needs overrides both (setPaused, from the server
    menu's own settings file, #10731).
  */
  var SURVIVAL_PAUSED = false;
  try {
    var settings = mp.getServerSettings() || {};
    SURVIVAL_PAUSED = typeof settings.thornswoodPauseSurvival === 'boolean'
      ? settings.thornswoodPauseSurvival
      : (settings.thornswoodServer === 'dev' && settings.port === 7787);
  } catch (e) {
    nlog('could not read survival settings:', e);
  }

  /*
    THE WHOLE OF THE BALANCE, IN ONE TABLE.

    Meters run 0 to 100 and 100 is full. Everything is per REAL hour, because
    a person's session is real time and Skyrim's clock runs twenty times
    faster: a meter on game time would empty while somebody read a sign.

    THE THREE RATES ARE BLADE'S SHAPE. Food empties in six hours, drink in
    three because it goes twice as fast, and rest in twenty, which is over
    three times the food meter as he asked. Six hours is longer than most
    sessions on purpose: the first version should be felt at the end of a long
    evening, not at the end of an hour.
  */
  var NEEDS = {
    // Per real hour, out of 100.
    /*
      TWO AND A HALF TIMES FASTER, asked for by name.

      Patrick, 23 September, after playing with them: "I think the food,
      water, and rest go down wayyyyy to slowly like it needs to go down 2.5x
      this speed".

      The old shape was food in six hours, drink in three, rest in twenty,
      chosen so the first version would be felt at the end of a long evening
      rather than the end of an hour. An evening is not how anybody plays
      this: a session is two hours and nothing ever moved far enough to
      matter. That made food empty in two hours and twenty four minutes,
      drink in an hour and twelve, and rest in eight hours.

      The approved tuning for #6481 cuts only the base food and drink drain
      by 20%: food now empties in three hours and drink in an hour and a half.
      Drink still goes twice as fast as food. Rest keeps its eight-hour clock,
      and the cold multipliers stay the same.
    */
    drain: { food: 2 * 100 / 6, drink: 2 * 100 / 3, rest: 2.5 * 100 / 20 },

    /*
      TEMPERATURE, AND IT IS THE ONE METER THAT IS NOT A CLOCK.

      Patrick, 22 September: "I forgot to say temp for cold/heat stuff for
      like snow and rain and swimming and fire and stuff."

      The other three only ever fall. This one moves BOTH WAYS toward whatever
      the place you are standing in is worth, so a meter at 50 is comfortable,
      0 is freezing and 100 is overheating. Standing by a fire in a blizzard
      should settle somewhere reasonable rather than one of them winning, and
      a target plus a rate is the shape that does that on its own.

      settleMinutes is a HALF LIFE, not a rate, and it used to be a rate. It
      said 60 "per real hour" and was fed into a power of a half, which is not
      what a rate means: the arithmetic came out at about half a point a
      minute, so walking into the Bannered Mare and standing in the fire would
      have taken the better part of an hour to read as warm. Patrick's five
      screenshots all say Fine 50 and the reason is mostly that nothing was
      reporting a place, but this would have been the next thing wrong.

      A half life says what it does: three minutes to get halfway to wherever
      you are standing, nine to be most of the way there. Long enough that
      crossing a bridge in the rain is not a meter event, short enough that
      going indoors out of a blizzard is felt while you are still taking your
      boots off.

      THE PLACES ARE WORTH WHAT PATRICK NAMED. Snow and swimming pull down,
      fire pulls up, rain is milder than snow, and indoors is simply
      comfortable. Everything unnamed is comfortable too, because a world
      where every unclassified cell is dangerous is a world that punishes
      walking into a room nobody has thought about yet.
    */
    comfort: 50,
    /*
      HOW FAST THE METER GOES WHERE IT IS GOING, AND IT IS TWO NUMBERS.

      Patrick, 23 September, standing in the Bannered Mare's fire pit with
      the client finally reporting it: "Fire is still not changing temp but I
      do catch on fire now and take damage". The client was right, the server
      was right, and the meter was moving: at one half life of three minutes,
      standing in a fire whose target is 84 took a 51 to 52.2 in ten seconds
      and 54.6 in thirty. Nobody stands in a fire for three minutes to find
      out whether a number is broken, and while they are walking about it
      never gets anywhere near the target at all.

      So warming is fast and cooling is not, which is also how it works: a
      fire warms you in seconds and a cold night takes you slowly. Thirty
      seconds to close half the gap toward warm puts a fire at 66 in ten
      seconds from 51, which is legible while you stand there; ninety seconds
      the other way means stepping back from it cools you visibly without the
      snow becoming an emergency the moment you walk into it.

      These are the only two numbers that decide whether any of this can be
      felt, so they are here and named rather than folded into one.
    */
    settleMinutes: 1.5,        // cooling toward a colder place
    settleWarmMinutes: 0.5,    // warming toward a warmer one
    place: {
      indoors: 58,     // a roof, which is most of the game
      outdoors: 40,    // under the sky with nothing falling on you
      rain: 34,        // wet and cold, but not dangerous on its own
      snow: 16,        // the reach, the pale, Winterhold, a blizzard
      water: 8,        // swimming, which is the fastest way to get cold
      shallow: 26      // wading: wet to the knees and able to walk out
    },

    /*
      WHAT KIND OF WATER, on top of being in it.

      Patrick, 23 September: "there should be different temperatures for
      different water types like ice, galciers, fresh water, shallow, etc".

      tools\waters.json reads the WATR record every cell and worldspace points
      at and sorts them into classes. This is what each class is worth, as
      degrees on or off the water place itself, so a class only ever matters
      to somebody who is actually in the water.

      THERE IS NO ICE WATER IN TAMRIEL and that is worth saying rather than
      faking: Bethesda named five records for cold water and all of them are
      Dawnguard's Frostreach. The sea off Dawnstar is the same DefaultWater as
      the sea off Riften. So the rest of a freezing swim comes from the
      weather, the hour and the height, which the exposure half already
      measures and which already apply to anybody in the water.

      SHALLOW IS THE PLACE, not the class: wading is its own word from the
      client, because how deep you are in it is the thing you can do something
      about.
    */
    water: {
      lava: 90,        // not water. Standing in it is standing in a forge.
      still: 10,       // an indoor pool, out of the wind
      marsh: 6,        // standing, shallow, sun warmed
      puddle: 12,      // barely water
      river: -5,       // moving, and moving water takes heat faster
      ice: -8,         // Frostreach, and the few records named for it
      deep: 0          // the sea and most lakes, which is the default
    },

    /*
      A FIRE IS A DISTANCE, NOT A PLACE.

      Patrick, 23 September: "temperature should be relative too so like if I
      am further away or closer to a fire it slowly rises and lowers as I walk
      away from the fire".

      The first version made fire one of the words the client could report and
      it beat everything else, so a campfire in a blizzard was worth exactly
      the same as the hearth in the Bannered Mare and stepping one pace back
      from either of them turned it off like a switch.

      So the client reports HOW FAR, and this is what it is worth at nothing
      and what it is worth at reach:

        at     added to the target when you are standing in it
        reach  where it has faded to nothing, in game units, and it has to be
               the same number the client scans with or half of the curve is
               off the end of it

      Added ON TOP of wherever you already are, which is what makes it read
      the way he described: indoors at a hearth is 58 and 34 more, a campfire
      in the open is 40 and 34, the same campfire in a blizzard is 16 and 34,
      and every one of them slides down to the place's own number as you walk
      away.
    */
    /*
      master is a Master Carver's fire or kiln (#1398):
      docs/systems/professions/woodworker.md, "the hottest the warmth rules
      allow: +48 at your feet, and still 0 at 300". See carverFire().
    */
    /*
      every and step: how often the server measures everybody's fire from
      where it has them, and how far they move before that changes the
      record (#6479, fireTick). 25 units is about 3 degrees of a fire.
    */
    fire: { at: 34, master: 48, reach: 300, every: 1000, step: 25 },

    /*
      AND IT SPREADS.

      Patrick, 23 September: "when people catch fire it should be able to
      spread to other people if they ade close enough".

      The client tells the server it is burning, the server looks for anybody
      standing close enough in the same cell, and their client catches. The
      server believes the report only where it can show the fire, in the
      coals or inside a catch it gave (reportBurning, #4722): the client
      draws the flames and the damage, and the server knows where everybody
      stands and where every fire is.

        spread   how close, in game units. About two paces, which is close
                 enough to be a choice rather than an ambush.
        catches  how long somebody burns for after catching it, before it goes
                 out on its own. Refreshed while they are still next to
                 whoever set them alight, so standing there is worse.
        every    how often the server looks. Two seconds, because a fire that
                 takes twenty to notice is not a fire.

      IT CANNOT RUN AWAY WITH ITSELF. Somebody who catches it becomes a source
      in their own right, which is what "spread" means, but a fire is never
      caught back by anybody it already came through (burnFrom, #6722). The
      clock alone did not stop it: each catch started a new one, so two
      people at a fire handed it back and forth until both were dead. Now a
      fire goes out once it has been through everybody standing there, and
      only somebody still in the coals keeps setting their neighbours alight.
    */
    burn: { spread: 220, catches: 5000, every: 2000 },

    /*
      WHAT YOU ARE WEARING, AND IT IS THE SECOND HALF OF THE ANSWER.

      Patrick, 23 September: "also clothing should affect temperature depening
      on what clothes and if you are weaing them no clothes should equal colder
      some clothes/armor should be hotter than others etc".

      tools\warmth.json says what every wearable in the load order is made of
      and what it covers, read off the ARMO records. This says what that is
      WORTH, which is balance and belongs here with the rest of it.

      EVERY PIECE COUNTS ON ITS OWN. Patrick, 23 September: "different types of
      clothes and wether one is on and others are like a hat, helmet, scarf,
      cape, shirt, pants, boots, gloves, etc are all counted individually and
      not grouped". So perPart has a line for every biped slot that comes
      between weather and skin, including the ones only the mods use: the
      cloak slot, the scarf slot and both hood slots. The names are the ones
      Build-WarmthTable.js writes into the table and the two have to agree.

      perPart is how much of a person each piece of kit is. A fully dressed
      person adds up to about one, so the fractions are what each piece is
      worth against being naked: a shirt is a quarter of the answer, boots are
      a fourteenth, and going barefoot in the snow costs exactly that much.

      material is how well it keeps weather out. Fur is the best thing in the
      game and metal is the worst, which is both true and the reason anybody in
      the Pale is dressed like that. An armour with no material keyword lands
      on cloth, the middle, so an unclassified mod piece is neither a blessing
      nor a punishment.

      EACH PIECE IS WORTH DEGREES (#6479). Patrick, 7 December: "Injdividual
      clothes should affect it so like 2 clothes items should be warmer than
      1" and "Different clothes/armor should be warmer or colder depending on
      the armour/clothes". Until then clothes only pulled the target toward
      comfortable by a share of how far the place was from 50, so on a mild
      day nothing anybody wore moved the number. Now each part somebody has
      covered is worth perPart x material x `degrees`, by the warmest piece
      on that part, and the parts add up: a shirt and boots are worth 10, a
      hood on top of them another 1 or 4, fur head to toe 33, a steel
      cuirass and boots 17 with their weight (below). Everything together is never worth more than `most` x
      `degrees`.

      AND WEIGHT COUNTS WITH THE MATERIAL. Patrick, 7 December: "While steel
      is technically cold we have to take in account the weight of the armor
      and clothes as well since you would be warmer in heavier stuff right?"
      Plate is worn over padding, and a heavy piece is a thick one. So each
      piece is also worth up to `weight.adds` more by how heavy it is for
      what it covers: its weight (the ARMO record's own, the table's w) over
      the share of a person it covers (perPart added up), counted from
      `weight.from`, where a shirt and shoes sit, and in full at
      `weight.full`, where a steel cuirass and most plate sit. A shirt and
      boots are no warmer for it, leather a little, steel near leather and
      Daedric plate near fur, which stays the warmest thing in the game.

      AND IT CUTS BOTH WAYS, which is the part that makes it a choice rather
      than a number to maximise. Less than everyday clothes is colder
      anywhere. More than them counts in full up to comfortable and at
      `heat` past it, so fur at a forge is hotter than a shirt, and fur in an
      inn is warm rather than an oven.
    */
    wear: {
      perPart: { body: 0.26, pelvis: 0.09, legs: 0.04, head: 0.10, hair: 0.03,
                 circlet: 0.01, ears: 0.01, neck: 0.04, back: 0.10,
                 chest: 0.05, shoulder: 0.03, arms: 0.04, hands: 0.05,
                 calves: 0.05, feet: 0.07 },
      material: { fur: 1.0, leather: 0.75, light: 0.55, cloth: 0.5,
                  heavy: 0.45, none: 0 },
      most: 0.8,
      heat: 0.25,
      degrees: 60,
      weight: { from: 15, full: 150, adds: 0.45 },
      /*
        BARE SKIN IS COLDER, WHEREVER YOU ARE (#6479).

        Patrick, 23 September: "no clothes should equal colder". Measured on
        the box on 6 December: the server records the clothes going on and
        off and the warmth table resolves every row, so the clothes were
        counted, and counted as worth under a degree on a mild day.

        So the place targets are for somebody in everyday clothes, cloth on
        the body and on the feet, which are worth 10 (everyday()). Whatever
        somebody has on is measured against that: bare skin is 10 colder
        anywhere, a roof and a fire included, boots alone 8, and anything
        warmer than a shirt and boots adds (see `degrees` above).
      */
      everyday: ['body', 'feet'],
      /*
        A Master Weaver's garment (#1398): "ignores 4 degrees of exposure on
        top of the table", docs/systems/temperature.md. mark is what the craft
        writes in front of its name, which is how a worn one is known. See
        weathered().
      */
      woven: { degrees: 4, mark: 'Master-Woven ' }
    },

    /*
      THE REST OF THE WEATHER AND THE REST OF THE PLACE.

      Patrick, 23 September: "the temp should also account for wind and all
      other weather reelated and environment factors".

      Degrees on or off whatever the place is already worth, and every one of
      them stops at a roof. See exposure() for what each is read from; these
      are what each is worth, which is the invented half.

      The wind is the big one on purpose. Standing still in the open in a
      blizzard should be the worst thing in the game that is not swimming, and
      fourteen off a snow target of 16 is two, which is as cold as this system
      goes.
    */
    weather: {
      wind: 14,        // the full gale, scaled down by how hard it is blowing
      townWind: 0.5,   // the share of it that gets past a town's walls and houses (#6479)
      snow: 6,         // snow falling on you, on top of the place
      rain: 4,
      cloud: 1,
      sun: 4,          // a clear day with no roof over you, and not at night
      night: 6,
      /*
        THE NIGHT IS THE SERVER'S CLOCK (#8318). Night is from nightFrom to
        nightUntil on the game's hour, the same cut the front plugin used on
        GameHour (#841). The engine's TimeService paints every sky from the
        realm clock the server sends as the game connects, plus the client
        setting hoursOffset, which the launcher writes as 0 (AutoJoin.cs).
        That clock is UTC until staff set the hour or the rate on Time and
        weather (#9741), so the server reads the game's own time off it
        (gameNowMs, mp.getRealmClock) rather than off the UTC hour (#10645),
        and rather than taking the night bit of a /place line, which anybody
        can type as 0.
      */
      nightFrom: 20,
      nightUntil: 6,
      highFrom: 6000,  // the tundra is about zero, Ivarstead about 3,000
      highPer1000: 1.2,
      highMost: 14,    // the Throat of the World, and then no worse
      /*
        A BLIZZARD OR A HEAVY STORM SLOWS TRAVEL (#3176). Patrick, 22 Oct, on
        his report page, B: "15% slower in a blizzard or heavy storm", recorded
        in docs/DECIDED.md as "A blizzard or heavy storm makes travel 15%
        slower and adds cold or wet; the right gear protects."

        A storm takes 15 off a walking speed of 100. A horse gets the
        storm's share alone through mountStorm (#8843). A storm is the
        s mark Build-WeatherTable.js puts on a rainy or
        snowy weather that its record names a storm. It stops at a roof, the
        same as every other line here. The cold and the wet are what the snow,
        rain and wind lines above already cost, and clothing is what pulls
        those back toward comfort; the slowdown is the storm itself, which no
        coat takes away.
      */
      storm: 15
    },

    /*
      WORKING COSTS REST, AND IT IS A COST PER SWING RATHER THAN A RATE.

      Blade: "When doing your skilled profession, it drains your Exhaustion
      faster. As you level up your skill it doesn't drain your exhaustion
      meter as fast."

      That was a multiplier on the drain for two minutes after each piece of
      work, and Patrick found what it is worth: "I didn't get anymore tired
      while mining or smithing". He is right, and the arithmetic says why.
      Rest drains 12.5 a real hour. Doubled for a novice, for two minutes,
      that is four tenths of one point for a whole spell of mining. It was
      working perfectly and nobody was ever going to feel it.

      So the work itself costs, on the swing, and the rank is what it costs
      rather than how fast the clock runs. A novice loses a point and a half
      a swing, which is twenty swings for a third of the meter and is a
      morning's work; a master loses half of that, which is the whole of what
      Blade asked for.

      THE MULTIPLIER IS GONE, not kept beside this. Two things charging for
      the same swing is how a number ends up twice what anybody meant, and
      the rate version is the one nobody could feel.
    */
    work: { novice: 1.5, advanced: 1.2, expert: 0.9, master: 0.6 },
    workRest: { novice: 1.0, advanced: 1.0, expert: 1.0, master: 1.0 },
    workFor: 120000,   // how long one swing counts as still working
    /*
      THE REST A PIECE OF WORK COSTS, BY CLASS AND PROFESSION (the Server
      Mechanics package's exhaustion panel, adapted; Patrick, 14 Dec 2026).
      The package charges energy per activity: a mining round, a smithing
      craft, a fishing attempt. Here a swing costs by its rank (work above),
      so staff set a multiplier on that cost for each class and profession
      on the Rest tab of the Esc menu: 1 is the cost as it is, 0 makes that
      work free, 2 doubles it. Empty here; the server menu block lays the
      saved ones over it at every load. The key is the progression block's
      xpGroupOf: a half and a school count as their profession.
    */
    workBy: {},

    /*
      Recovery, per real hour, by where somebody is resting.

      Patrick's ladder on #1603, "use some common sense": a bed is better than
      a campfire, a bed or bedroll nobody lends you is a little better than
      sitting, a campfire with a bedroll is better than a campfire alone, and
      so on up to your own bed. So: a seat 20, a bed or bedroll nobody can lend
      you 25 (rough), a seat with a fire in reach 35 (campfire), rough with a
      fire in reach 45 (camp), a bed you are allowed in 50 (inn: a guest, or a
      key or deed carried), your own bed 80. The bard is added on top of
      whatever the place already gives.

      Which kind somebody gets is the beds' answer in the property block, by
      what the server saw them press, never the word after /rest (#1392, #1607).

      AN INN OR A TEMPLE NOBODY HOLDS IS ITS OWN KIND (#2246): common, and
      commonfire with a fire in reach (restPlaceOf in the property block).
      Djinn's ask on #2246 is that resting at an inn or a temple gives back
      more than the wild. Patrick, 12 Oct 2026, on #2246: 40 an hour, and 45
      by a fire, the road's own number by a fire. Better than a bedroll on
      the road (25), still under a bed you are allowed in (50) and your own
      (80), so the #1603 ladder holds.

      A BEDROLL RESTS LESS THAN A BED (#8129). Patrick, 6 Dec 2026, with his
      answer that a bedroll may be laid anywhere outdoors outside towns:
      "bedrolls shouldnt rest as much as a normal bed though aswell". Until
      then a bedroll was a bed here, whose it was decided the rate and not
      what it was made of. Now each place a bed rests you has a bedroll of
      its own, under it: whose it is still decides which row, and the roll
      rows are each below their bed. The two on the road keep #1603's ladder
      too: a bedroll nobody lends you (rollrough, 22) is still a little better
      than a seat (20) and under a bed there (25), and a bedroll by a fire
      (rollcamp, 38) is still better than a campfire's seat (35) and under a
      bed by a fire (45). Which row is the beds' answer in the property
      block, by the bed's own record (bedKind).
    */
    recover: { sit: 20, rough: 25, campfire: 35, camp: 45, inn: 50, bed: 80,
               common: 40, commonfire: 45,
               rollrough: 22, rollcamp: 38, rollcommon: 35, rollcommonfire: 40, rollinn: 45, rollbed: 70 },
    bard: 25,

    /*
      WHAT THE TIME AWAY DOES, BY WHERE SOMEBODY LOGGED OUT (#1606, #2246).

      One row for each kind of rest they were in when they left, and up for
      somebody who left on their feet. Each row is four things:

        drain  the share of the ordinary clock the whole time away costs
               hunger, thirst and rest. 1 is all of it, the same as being
               awake in the world; 0 would be nothing at all.
        floor  the time away takes no meter below this. A meter already
               under it is left where it was. 0 is no floor.
        rest   after a night away, rest is at least this. 0 gives nothing.
        food, drink  after a night away, added to hunger and to thirst, on
               what the time away left.

      Logging out in a bed was Blade's: "laying down in a bed in an inn or
      your home when you log out will give you bonuses when you come back".
      Full rest on return and 25 back on hunger and thirst, because somebody
      who slept properly did not also starve. It is a rule about where to
      sleep, not a bonus for logging out at a clever hour. Which beds give it
      was asked on #1606 and built as the suggested answer: your own bed, and
      a bed you are allowed in (a night the holder gave you, or the
      building's key or deed carried). A bed or bedroll nobody can lend you is
      the road, and gives nothing.

      #2246 asked for the rest of this table: logging out should give the
      most back, an inn or a temple the highest share, the wild the least.
      Measured on #2246 before this: every row drained the whole clock, so a
      new character who logged out anywhere but a bed of their own and came
      back after a night found hunger, thirst and rest all at 0, spent on
      all three, and every new character arrives in an inn nobody holds.

      Patrick, 12 Oct 2026, on #2246, the recommended table:
        - in a bed indoors, your own, one you are allowed in, or an inn or
          temple bed nobody holds, nothing drains while you are away;
        - anywhere else, a bedroll or a bed on the road, a seat, or on your
          feet, half the clock, and never under 25;
        - a night away in an inn or temple bed nobody holds gives rest to
          100 and 15 on hunger and thirst, under your own bed's and a bed
          you are allowed in's 25;
        - a night on a bedroll or a bed on the road leaves rest at least 50
          and nothing on hunger or thirst; a seat or your feet, nothing;
        - the clock itself (drain, above) stays as he set it on 23 Sep.

      A BEDROLL (#8129) has its bed's row with less rest after a night: 80
      where the bed gives 100, 40 where the bed on the road gives 50. Its
      bed's drain, floor, hunger and thirst stay, since those are about
      where you slept and not what on.

      sleptFor is how long away is a night: 8 hours on the game clock, which
      runs twenty times real time, so 24 real minutes. Away for less is no
      night, only the drain. Without it, lying down at home and logging
      straight back in would put 25 on hunger and thirst every time.
    */
    away: {
      bed:        { drain: 0, floor: 0, rest: 100, food: 25, drink: 25 },
      inn:        { drain: 0, floor: 0, rest: 100, food: 25, drink: 25 },
      common:     { drain: 0, floor: 0, rest: 100, food: 15, drink: 15 },
      commonfire: { drain: 0, floor: 0, rest: 100, food: 15, drink: 15 },
      camp:       { drain: 0.5, floor: 25, rest: 50, food: 0, drink: 0 },
      rough:      { drain: 0.5, floor: 25, rest: 50, food: 0, drink: 0 },
      // A bedroll (#8129): its bed's row, with less rest after a night.
      rollbed:        { drain: 0, floor: 0, rest: 80, food: 25, drink: 25 },
      rollinn:        { drain: 0, floor: 0, rest: 80, food: 25, drink: 25 },
      rollcommon:     { drain: 0, floor: 0, rest: 80, food: 15, drink: 15 },
      rollcommonfire: { drain: 0, floor: 0, rest: 80, food: 15, drink: 15 },
      rollcamp:       { drain: 0.5, floor: 25, rest: 40, food: 0, drink: 0 },
      rollrough:      { drain: 0.5, floor: 25, rest: 40, food: 0, drink: 0 },
      campfire:   { drain: 0.5, floor: 25, rest: 0, food: 0, drink: 0 },
      sit:        { drain: 0.5, floor: 25, rest: 0, food: 0, drink: 0 },
      up:         { drain: 0.5, floor: 25, rest: 0, food: 0, drink: 0 }
    },
    sleptFor: 24 * 60000,

    /*
      What a thing is worth. The default is what an unlisted food or drink
      gives, so the table never has to be complete for the system to work, and
      an ingredient nobody thought about is a small meal rather than nothing.

      ALE IS THE ONE THAT COSTS SOMETHING, which is Blade's "Ale fills your
      thirst meter faster but has negative effects (TBD)". It is the best drink
      in the game and it takes rest off you, so a night at the inn is a real
      choice rather than a free one.
    */
    food: { def: 15 },
    drink: { def: 20 },
    /*
      A POTION IS A LIQUID AND A SWALLOW. Patrick, 23 September: "Potions
      and poisons should be counted towards thirst they are liquids". It is
      a mouthful rather than a drink, so it is worth a quarter of one, and a
      poison counts the same because applying one to a blade and drinking it
      fire the same event and nothing here can tell them apart.
    */
    /*
      THE POTION WINDOW (#1382). potions.md: "Inside 60 seconds, the first
      potion does what it says. The second heals or buffs at 50%. The third
      at 25%. The fourth and after do the sip of thirst and nothing else.
      The window is from the first swallow." The server applies a potion's
      effects itself (EatItemEvent in the engine) and the client's own heal
      is cropped to regeneration, so the scale is handed to the engine in
      onEatItem before anything lands, through eatItemScale (skymp #62).
    */
    potion: { def: 5, windowSeconds: 60, scales: [1, 0.5, 0.25, 0] },

    /*
      WATER YOU CARRY (#1382). drink.md's table: a well, an inn or a filled
      skin is 20 and safe; a river unboiled is 20 and can foul you; marsh, a
      puddle or standing water is 15 and fouls you more often; the sea is 10
      and salt. The chance of fouled water is the disease block's own
      (EXPOSED.fouled), so it is named here and rolled there. Patrick, 12 Oct
      2026: Frostreach ice water and well water are safe without boiling;
      rivers, lakes and streams must be boiled. Boiled water is safe. And
      20 October 2026 (#1382): lake water is worth what river water is, 20
      thirst and the river's chance of fouled water unboiled, so the water
      bucket by a lake fills river water.
    */
    waterSource: {
      safe: { thirst: 20, fouled: '' },
      well: { thirst: 20, fouled: '' },
      ice: { thirst: 20, fouled: '' },
      boiled: { thirst: 20, fouled: '' },
      river: { thirst: 20, fouled: 'river' },
      standing: { thirst: 15, fouled: 'standing' },
      sea: { thirst: 10, fouled: 'sea' }
    },
    // tools\waters.json's classes (WATERS) to the rows above. Lava is not
    // water and fills nothing. A lake is the deep class, which is the sea's
    // row unless WATERS names it otherwise.
    waterClass: { river: 'river', still: 'standing', marsh: 'standing', puddle: 'standing',
                  deep: 'sea', ice: 'ice' },
    // drink.md: "Boiling is a cook fire, a minute at it." Leaving the fire
    // before the minute is up, as the client reports it, loses the boil.
    boilSeconds: 60,
    /*
      An empty wine bottle fills; what it fills into says where the water
      came from (#4790). full is Clean Water, clean: a well's, a boil's or
      an inn's, the content plugin's own since #9569 (until then it was
      Capital Windhelm Expansion's Glacier Water, which left the collection
      with that mod). river is the content plugin's River Water, which the water
      bucket fills and a boil turns into full. Each is a record of its own,
      so the bottle carries where it came from through a trade, a sale, a
      drop or a chest, and a drink is judged by the bottle drunk. Before
      #4790 every filled bottle was the one clean record and the server counted
      sources on the person who filled it, a count that stayed behind when
      a bottle left their pack.
    */
    waterItems: { empty: 'f2012:Skyrim.esm', full: '18042:Thornswood-Content.esp', river: '18040:Thornswood-Content.esp' },
    /*
      THE WELLS (Patrick, 12 Oct 2026): activating a well with an empty bottle
      fills it, at the game's own activation range. Every placed vanilla well
      is a STAT, and a static raises no activation, so nothing reaches the
      server from one (#1382, issuecomment-6129142274). wellActivators is the
      list of activator bases the content plugin puts on each well (WELLS,
      scripts\dev\Build-WellTable.py, has where they go). Since #1382 that is
      the well bucket, ThornswoodActivatorWellBucket, which the content
      plugin stands beside each well scripts\dev\Build-StationSites.py finds
      a clear spot at (game\data\station-sites.json, kind well: 17 of the
      30, and why each other one is left out).
      Once somebody fills at a well, that well is done for THEM for one
      in-game day. The game clock runs twenty times real time, so a day is
      72 real minutes. This is the one number to change.
    */
    wellActivators: ['18030:Thornswood-Content.esp'],
    /*
      THE WATER BUCKET (#1382, Patrick, 12 Oct 2026: drawing spots at rivers
      and lakes). The content plugin stands it on the bank of the river or
      lake nearest each town with a forge (game\data\station-sites.json,
      kind river). Activating it fills an empty bottle with river water,
      which must be boiled; lake water is worth the same (Patrick, 20 Oct
      2026), so one bucket serves both. No cooldown: drink.md gives a river
      none.
    */
    riverActivators: ['18031:Thornswood-Content.esp'],
    wellCooldownMinutes: 72,
    // Boiling is activating a cooking spot (Patrick, 12 Oct 2026): the
    // workbench keyword the cooking recipes are made at, CraftingCookpot,
    // as BENCH_BY_BASE names it. A plain campfire is a static or a light and
    // raises no activation.
    cookKeyword: 'a5cb3:Skyrim.esm',
    /*
      WHAT A MEAL IS WORTH, BY ITS GROUP (#1382, the approved list,
      issuecomment-6127545395). docs/systems/food.md: raw meat or fish 8 and
      can start food sickness, cooked 25, ordinary food 15, and a soup, stew
      or chowder is food and 10 thirst. A soup counts as cooked, so it is 25
      and 10 (Patrick, 12 Oct 2026, decision 2 on #1382): cooking a stew is
      never worse than cooking a chop. Ingredient, prepared and drugs are
      ordinary until the drug effect lands. FOOD_GROUPS (game/data/
      food-groups.json) says which record is in which group, by record, never
      by name. Burnt is a quality level a cook can come out at, not a group.

      ONLY A PROPERLY COOKED MEAL RESTORES HEALTH AND STAMINA (#8082).
      Patrick, 5 December 2026: basic food and a burnt meal still count as
      food, but they restore neither; a dish a Cook makes at the pot or the
      oven, plain or fine, does (bought or found, it is the same record, so
      it does too). restore is the share of each bar a meal puts
      back the moment it goes down (0.1 is a tenth of the bar), given by the
      server, so a fine dish (a record of its own, which carries none of the
      plain dish's magic) restores what its plain dish does. A feast restores
      twice as much, as its help is twice as strong. Raw food, ingredients,
      prepared food (bread, cheese, sweets) and the drugs have no restore,
      and the Burnt Meal is not a group, so it never reaches this row. The
      dish's own vanilla magic stays taken away (FOOD_GROUPS.strip), so the
      restore here is the only one, and a potion still does the real healing.
    */
    foodGroup: {
      raw: { food: 8, sick: 'raw' },
      cooked: { food: 25, restore: { health: 0.1, stamina: 0.1 } },
      soup: { food: 25, drink: 10, restore: { health: 0.1, stamina: 0.1 } },
      ingredient: { food: 15 },
      prepared: { food: 15 },
      drugs: { food: 15, drug: true },
      // A festival dish (#3152) is food.md's feast: 40.
      feast: { food: 40, restore: { health: 0.2, stamina: 0.2 } }
    },
    /*
      A COOKED MEAL'S HELP (#2682). Patrick, 18 October 2026: a cooked meal
      gives only its temperature help by default, so a soup, stew or chowder
      warms; stamina recovery or the disease guard comes only when the cook
      adds one extra ingredient at the pot. Which group warms by default,
      which extra gives which help and which seasoned dish is which are data,
      in FOOD_GROUPS.season (game/data/food-groups.json). These are the
      numbers, from docs/systems/food.md: the temperature target 4 degrees
      warmer, or stamina recovery +10%, for 20 real minutes. The disease
      guard's own numbers are the injury block's MEAL_GUARD (#2684), and it
      is that block's guarded() that gives it; there is no second guard here.
      One help at a time: a meal with a help replaces the one before it.
    */
    mealHelp: {
      minutes: 20, warm: 4, stamina: 10,
      /*
        A FEAST (#3152). food.md: "A feast is the same list at double the
        help and half the time, so the disease chance is a quarter." The
        festival dishes are the feasts, and which help each gives is
        FOOD_GROUPS.feasts. The guard's quarter is the injury block's
        MEAL_GUARD.feast; the warmth and stamina are doubled here.
      */
      feast: { strength: 2, time: 0.5 },
      lines: {
        warm: 'The heat of it settles in your chest.',
        stamina: 'It sits well. You could walk a long way on that.',
        guard: 'It is sharp with the seasoning. You feel hale for it.'
      }
    },
    /*
      HOW A COOK COMES OUT (#2906). Patrick, 20 October 2026, B: three
      levels, burnt, plain and fine, the odds by the cook's rank in the half
      the recipe is, and a fine dish's help lasts 30 real minutes instead of
      20. Burnt is food.md's row: 8 hunger, and stamina recovery -10% for 10
      real minutes. Which record is the burnt meal and which is each dish's
      fine one is FOOD_GROUPS.quality (game/data/food-groups.json); the odds
      are these, the defaults the #2906 plan set, each a chance out of 1, the
      rest plain. Grand Chef's second portion is the same quality as the
      first: one roll, and the engine gives the batch twice (craftOutput).
    */
    cookQuality: {
      odds: {
        novice: { burnt: 0.2, fine: 0.05 },
        advanced: { burnt: 0.1, fine: 0.1 },
        expert: { burnt: 0.05, fine: 0.2 },
        master: { burnt: 0, fine: 0.35 }
      },
      fineMinutes: 30,
      burnt: { food: 8, stamina: -10, minutes: 10 },
      lines: {
        burnt: 'It caught on the heat. What comes off it is a Burnt Meal.',
        fine: 'It comes out well. This one is fine work.',
        ateBurnt: 'It is burnt. It fills a corner and sits heavy.'
      }
    },
    /*
      THE DRUG (#1382). docs/systems/exhaustion.md, A stimulant: "Skooma holds
      the drain at zero for 10 minutes, then costs 30 rest and 10 hunger. A
      second dose inside the window does not stack. It refreshes the clock and
      adds the crash again." All six drugs on the approved list
      (issuecomment-6127545395) take it. Real minutes.
    */
    drug: { holdMinutes: 10, crashRest: 30, crashFood: 10,
      /*
        WITHDRAWAL (#3153). Patrick, 22 Oct 2026, A on his report page:
        "Withdrawal after 3 uses in a day: stamina and magicka regen down 10%
        for 30 minutes." docs/systems/exhaustion.md, A stimulant. A use is a
        dose; the day is the last 24 real hours, the way every other number
        here is real time. When the window of a dose that is the third or
        more inside that day ends, withdrawal runs for its 30 minutes from
        that end, on top of the crash.
      */
      withdrawal: { uses: 3, dayHours: 24, minutes: 30,
                    cost: { staminaRateMult: -10, magickaRateMult: -10 },
                    line: 'Your hands shake and you want another dose. Withdrawal sets in.' } },
    /*
      TEA (#1382). docs/systems/exhaustion.md, A stimulant: "A tea holds the
      rest drain at half for 20 real minutes, then costs 15 rest more than
      those 20 minutes would have." A second cup inside the window refreshes
      the clock and owes the crash again, as a drug does. The teas are the
      content plugin's (Patrick, 12 Oct 2026, decision 4), group tea in
      FOOD_GROUPS. A tea is a drink, so it is also NEEDS.drink.def of thirst.
      Where a drug's window and a tea's overlap, the drug's zero is the one
      that holds.
    */
    tea: { holdMinutes: 20, share: 0.5, crashRest: 15 },
    /*
      EATING TAKES TIME, AND A FULL STOMACH SICKENS (#1382). docs/systems/
      food.md: "Eating takes 8 seconds. Another meal in that window does
      nothing. At 90 hunger or above, another meal does not raise the meter
      and starts food sickness instead." The sickness is the disease block's
      exposed(actorId, 'food', 'full'), which owns the chance.
    */
    meal: { eatSeconds: 8, fullAt: 90 },
    // What eating spoiled food says (#3163); the sickness says its own line.
    spoiledLine: 'It has gone off. It fills nothing.',
    /*
      COLD SPEEDS HUNGER AND THIRST (#1382). docs/systems/hunger.md and
      thirst.md: while the cold band is weary the clock runs at 1.25, at bad
      1.5, at spent 2. Heat does not speed it.
    */
    coldDrain: { fine: 1, weary: 1.25, bad: 1.5, spent: 2 },
    /*
      WET LASTS 3 MINUTES (#1382). docs/systems/temperature.md: "Rain and
      swimming leave you wet for 3 minutes after you are under a roof or out
      of the water. The exposure from rain or from the water place fades
      across those 3 minutes. It does not snap off at the door." The wet
      places are the rain and the water the server measures (#8318).
    */
    wetMinutes: 3,
    /*
      HOW DEEP IS WADING AND HOW DEEP IS SWIMMING (#8318). The water over
      somebody's feet, measured by the server from the water planes and the
      placed waters of the load order (GROUND, Build-GroundTable.js): above
      the feet and under `deep` is wading, the shallow place, and `deep` or
      more is the water place. 70 is the front plugin's WADE_DEEP, about
      waist deep on a character 128 units tall (test-8318-typed-place.js
      holds the two together).
    */
    wading: { deep: 70 },
    wetPlaces: { rain: true, water: true, shallow: true },
    /*
      WET CLOTHES KEEP LESS HEAT, AND A FIRE DRIES THEM (#6479). Patrick,
      7 December, yes to "wet clothes keep less heat after rain or
      swimming, and they dry out by a fire". While you are wet, in the rain
      or the water and through the 3 minutes after, what you wear is worth
      `clothes` less, in step with how wet you still are (wetness). The 3
      minutes run `fireDries` times as fast at a fire's feet, falling to
      once at its reach, so standing at a hearth dries you in under one.
    */
    wetWear: { clothes: 0.5, fireDries: 4 },
    /*
      A TENT IS SHELTER (#6479). Patrick, 7 December, yes to "wind makes it
      colder, and a wall or a tent gives shelter from it". Standing inside a
      placed tent (TENT_SPOTS, out of Build-TentTable.js) stops the wind and
      what falls: no wind, no rain, snow or cloud on you, and rain is the
      open air instead, so you dry off. Night, height and the season still
      reach you, because a tent is not a fire or a house. `feet` is how far
      below the floor of the tent's box someone's feet may stand and still
      be in it, for ground that slopes under the canvas.
    */
    tent: { feet: 64 },
    /*
      MOVING WARMS YOU, STANDING STILL OUT OF DOORS COOLS YOU (#6479).
      Patrick, 7 December, yes to "running or working warms you a little,
      and standing still cools". The server reads it off what it already
      holds, every second (fireTick): how far somebody went since the last
      second, and when they last worked (worked(), NEEDS.workFor).

        run        degrees added while moving at runSpeed units a second or
                   faster (a walk is about 100, a run about 350)
        work       degrees added while a swing, a craft or a gather is still
                   counting (workFor)
        still      degrees taken after stillAfter of moving under stillMove
                   units, under the sky only: nobody gets cold sitting by an
                   inn's hearth
    */
    activity: { run: 3, work: 3, still: -2, runSpeed: 250, stillMove: 30, stillAfter: 60000 },
    /*
      A HOT DRINK WARMS YOU, ALE AND MEAD ONLY FOR A WHILE (#6479). Patrick,
      7 December, yes to "hot food and drinks warm you, and mead warms you
      only for a short while". A hot meal already warms 4 for 20 minutes
      (mealHelp). A tea is `tea` warmer for teaMinutes from the cup. An ale
      or a mead is `ale` warmer the moment it goes down, falling to nothing
      over aleMinutes, read off the ale clock the drink already keeps.
    */
    drinkWarm: { tea: 3, teaMinutes: 10, ale: 4, aleMinutes: 3 },
    /*
      ALE, AND IT GETS WORSE WITH EVERY ONE.

      Patrick, 23 September: "alcohol should make you more hungry and give a
      drink effect over amounts drunken getting worse with each drink of
      alcohol".

      So one is a good drink and a small cost. The fourth is barely a drink
      at all and a real cost, and none of it is hidden: the line says which
      one this was.

        drink   what the first one quenches, in meter points
        rest    what the first one costs in tiredness
        food    what it costs in hunger, because drinking makes you hungry
        worse   how much of each cost the NEXT one adds, as a fraction: at
                0.6 the second is 1.6 times the first and the fourth is 2.8
        less    how much of the thirst each one after the first loses, so
                the fifth ale is nearly no use as a drink at all
        sober   how long a drink hangs about, in real minutes, before it
                stops counting toward the next one
    */
    ale: { drink: 30, rest: -8, food: -6, worse: 0.6, less: 0.25, sober: 45,
      /*
        THE HELP (#1382), docs/systems/drink.md: "The first two also give
        +0.05 melee damage for 5 real minutes. The third and after do not."
      */
      help: 0.05, helpMinutes: 5, helpThrough: 2,
      /*
        THE HANGOVER (#3153). Patrick, 22 Oct 2026, A on his report page:
        "Hangover: stamina regen down 25% for 10 minutes." It is what being
        drunk leaves when it wears off: the 45 minutes pass, in the world or
        while logged out (then it starts on the way back in). A night in a
        bed sleeps it off instead, and a physicker's remedy ends it early.
        docs/systems/drink.md.
      */
      hangoverMinutes: 10, hangover: { staminaRateMult: -25 },
      hungLine: 'Your head pounds and your legs are slow. You are hung over.',
      /*
        DRUNK (#1382), docs/systems/drink.md: "Drunk, from the third ale until
        you sleep or the 45 minutes pass: the client draws a sway and a soft
        edge." The server keeps drunk on the needs record and the HUD script
        hands it to the front plugin, which draws the content plugin's
        ThornswoodDrunkImod (Patrick, 12 Oct 2026, decision 3).
      */
      drunkFrom: 3 },

    /*
      The bands, and what each one costs.

      Nothing at all above 50, so half a meter is not a penalty and most of a
      session is unaffected. Then three steps. The names are what a person is
      told they are, because a number on a panel is not a feeling and "you are
      starving" is.
    */
    bands: [
      { at: 50, name: 'fine' },
      { at: 25, name: 'weary' },
      { at: 10, name: 'bad' },
      { at: 0, name: 'spent' }
    ]
  };

  /*
    WHAT EACH BAND DOES TO A CHARACTER, by meter.

    Every name here is an engine actor value that this repo has already proved
    it can set: they are the same names TUNING.perPoint uses, which the client
    applies through treeApplyNow. Nothing invents an actor value, because a
    name the game cannot resolve is set to 0 quietly and nothing says so, which
    is written out at length over perPoint and is not a lesson worth learning
    twice.

    attackDamageMult is a MULTIPLIER and everything else is a flat amount. That
    is why its numbers are small and the rest are not. Also written out over
    perPoint, where a 5 was once six times melee damage.

    Hunger takes your strength, thirst takes your magic and your legs, and
    exhaustion takes a little of everything, which is Blade's split.
  */
  var COST = {
    food: {
      fine:  {},
      weary: { stamina: -20, attackDamageMult: -0.05 },
      bad:   { stamina: -40, attackDamageMult: -0.10 },
      spent: { stamina: -60, attackDamageMult: -0.20, health: -20 }
    },
    drink: {
      fine:  {},
      weary: { magicka: -20, speedMult: -3 },
      bad:   { magicka: -40, speedMult: -7 },
      spent: { magicka: -60, speedMult: -12, magickaRateMult: -30 }
    },
    rest: {
      fine:  {},
      weary: { stamina: -10, magicka: -10, speedMult: -2 },
      bad:   { health: -15, stamina: -25, magicka: -25, speedMult: -5, attackDamageMult: -0.05 },
      spent: { health: -30, stamina: -45, magicka: -45, speedMult: -10, attackDamageMult: -0.15 }
    }
  };

  /*
    TEMPERATURE COSTS FROM BOTH ENDS, which is why it is not in COST above.

    The other three are worse the lower they are, so one band table each is
    enough. This one is worst at BOTH extremes and fine in the middle, so it
    is read as a distance from comfort rather than as a level.

    Cold takes your hands: stamina and speed, and at the far end health,
    because that is what freezing does. Heat takes your wind and your magic:
    stamina and magicka regeneration, and it never touches health, because
    being too warm in Skyrim should be a nuisance and not a death.
  */
  var TEMP_COST = {
    cold: {
      fine:  {},
      weary: { staminaRateMult: -20, speedMult: -2 },
      bad:   { staminaRateMult: -40, speedMult: -6, stamina: -20 },
      spent: { staminaRateMult: -60, speedMult: -12, stamina: -40, health: -25 }
    },
    hot: {
      fine:  {},
      weary: { staminaRateMult: -15 },
      bad:   { staminaRateMult: -35, magickaRateMult: -20, stamina: -15 },
      spent: { staminaRateMult: -55, magickaRateMult: -40, stamina: -35 }
    }
  };

  /*
    How far from comfort counts as what. A distance, in meter points.

    Comfort is 50, so 'spent' at 40 away means 10 or 90 on the meter: you have
    to be most of the way to an extreme before it is serious, and the middle
    twenty points either side cost nothing at all.
  */
  var TEMP_BANDS = [
    { at: 40, name: 'spent' },
    { at: 30, name: 'bad' },
    { at: 20, name: 'weary' },
    { at: 0, name: 'fine' }
  ];

  /** Which way, and how badly, the temperature is wrong. */
  function tempBand(v) {
    var away = Math.abs(clamp(v) - NEEDS.comfort);
    var name = 'fine';
    for (var i = 0; i < TEMP_BANDS.length; i++) {
      if (away >= TEMP_BANDS[i].at) { name = TEMP_BANDS[i].name; break; }
    }
    return { name: name, cold: clamp(v) < NEEDS.comfort };
  }

  /* Below this, a person is too tired to make anything. Blade: low exhaustion
     hits "everything including your ability to craft". A gate rather than a
     number, because a half made sword is not a thing. */
  var CRAFT_REST = 15;

  function clamp(n) {
    n = Number(n);
    if (!isFinite(n)) { return 100; }
    return n < 0 ? 0 : (n > 100 ? 100 : n);
  }

  /** The band a meter is in. See NEEDS.bands. */
  function bandOf(v) {
    v = clamp(v);
    for (var i = 0; i < NEEDS.bands.length; i++) {
      if (v >= NEEDS.bands[i].at) { return NEEDS.bands[i].name; }
    }
    return 'spent';
  }

  function fresh() {
    return { food: 100, drink: 100, rest: 100, temp: NEEDS.comfort,
             at: Date.now(), resting: '', worked: 0, place: '',
             sky: '', night: false, roof: false, tent: false, high: 0 };
  }

  function read(actorId) {
    var v = null;
    try { v = mp.get(actorId, NEEDS_PROPERTY); } catch (e) { v = null; }
    return normalizedNeeds(v);
  }

  function normalizedNeeds(v) {
    if (!v || typeof v !== 'object') { return null; }
    return {
      food: clamp(v.food), drink: clamp(v.drink), rest: clamp(v.rest),
      // A character stored before temperature existed has no temp. Comfortable
      // is the right answer for them: nobody should log in freezing because a
      // meter was added while they were away.
      temp: (typeof v.temp === 'number') ? clamp(v.temp) : NEEDS.comfort,
      at: Number(v.at) || Date.now(),
      survivalPaused: v.survivalPaused === true,
      resting: String(v.resting || ''),
      worked: Number(v.worked) || 0,
      place: String(v.place || ''),
      // A drug's window and the crashes it owes (#1382), kept across reads.
      drugUntil: Number(v.drugUntil) || 0,
      drugCrash: Number(v.drugCrash) || 0,
      // When each dose of the last day went down, and when withdrawal ends
      // (#3153, NEEDS.drug.withdrawal).
      doses: dosesKept(v.doses),
      withdrawalUntil: Number(v.withdrawalUntil) || 0,
      // Whether that window is still open, for the HUD's high icon (#3143).
      drugged: !!v.drugged,
      // And a tea's (#1382).
      teaUntil: Number(v.teaUntil) || 0,
      teaCrash: Number(v.teaCrash) || 0,
      /*
        THE REST OF WHAT THE CLIENT REPORTS, AND LEAVING IT OUT COST AN HOUR.

        This function does not hand back what was stored, it rebuilds a clean
        object field by field, which is right: it is the boundary where
        somebody else's JSON becomes numbers this file can do arithmetic on.
        It also means a field that is not named here is dropped on the next
        read. sky, night, roof, high and fire were written by place() and gone
        three seconds later, so every temperature came out as the bare place
        value with no wind, no night, no altitude and no fire.

        The symptom was the meter looking exactly like it did before any of it
        was written, which is the most expensive kind of bug there is.
      */
      // The weather by its plugin (#9874), "817:Cathedral Weathers.esp". A bare
      // number is no weather: it says nothing without the load order it was
      // read under, and the next /place or tick names the sky again.
      sky: (typeof v.sky === 'string' && v.sky.indexOf(':') > 0) ? v.sky : '',
      // Compare the last value sent to the rider even on a same-clock settle.
      mountStorm: typeof v.mountStorm === 'number' ? v.mountStorm : null,
      night: !!v.night,
      roof: !!v.roof,
      // Inside a placed tent, as tentHere last measured it (#6479).
      tent: !!v.tent,
      high: Number(v.high) || 0,
      fire: (typeof v.fire === 'number') ? v.fire : -1,
      // The ales lately and when the last went down (#1677). consumed() reads
      // them through settle(), so without them every ale was the first.
      ale: Number(v.ale) || 0,
      aleAt: (typeof v.aleAt === 'number') ? v.aleAt : null,
      // Whether the third ale is still counting, for the screen (#1382).
      drunk: !!v.drunk,
      // The end of the 8 seconds a meal takes (#1382), so a second meal
      // inside it is still refused after the next read.
      eatUntil: Number(v.eatUntil) || 0,
      // When the last wet place was left, and what that place was worth
      // with its water, so the 3 minutes of wet survive a read (#1382).
      wetFrom: Number(v.wetFrom) || 0,
      wetPlace: (typeof v.wetPlace === 'number') ? v.wetPlace : null,
      // The first two ales' damage help (#1382), and when a hangover ends (#3153).
      aleHelpUntil: Number(v.aleHelpUntil) || 0,
      hangoverUntil: Number(v.hangoverUntil) || 0,
      // Which after-effect or high the screen shows, for the HUD script (#3153).
      look: String(v.look || ''),
      // A cooked meal's warmth or stamina help and when it ends (#2682).
      // The disease guard is kept by the injury block, not here.
      mealHelp: String(v.mealHelp || ''),
      mealHelpUntil: Number(v.mealHelpUntil) || 0,
      // True while that help is a feast's, twice as strong (#3152).
      mealFeast: !!v.mealFeast,
      // When a burnt meal's slow stamina ends (#2906).
      burntUntil: Number(v.burntUntil) || 0,
      // A boil under way, and the wells this person has filled at lately
      // (#1382). Where carried water came from is the bottle's own record
      // (#4790, NEEDS.waterItems), never a count here.
      boilFrom: (typeof v.boilFrom === 'number') ? v.boilFrom : null,
      boilFire: !!v.boilFire,
      wellAt: wellsUsed(v.wellAt)
    };
  }

  /*
    A WRITE THE ENGINE REFUSES STOPS WHATEVER MADE IT (#5999).

    mp.set refuses a needs record only with a reason: the form is gone
    ("Form with id ... doesn't exist", a character deleted or released while
    something still held its number) or the property was never made. Until
    #5999 this caught the refusal and answered false, and not one caller read
    the answer, so settle(), worked() and the rest carried on as if the
    meters were saved: a swing of work was counted with its rest never
    taken, a meal was said to go down with its hunger never filled, and
    nothing reached the log.

    So the refusal is said here, with the engine's own reason, and goes up
    as a throw. Every caller stops at the write it made, before its line,
    its effects or the next step that leans on the record, and the work
    gates already let a throw from worked() go up uncounted (#4955). A
    caller that answers for itself (setForTesting) catches it and says
    nothing changed. notSaved marks it, so a loop that logs its own
    failures does not say this one twice.
  */
  function write(actorId, n) {
    if (SURVIVAL_PAUSED) { n.survivalPaused = true; }
    n.mountStorm = mountStorm(actorId, n);
    heading(actorId, n);
    try { mp.set(actorId, NEEDS_PROPERTY, n); }
    catch (e) {
      var who = Number(actorId).toString(16);
      var why = (e && e.message) ? e.message : String(e);
      nlog('the needs of', who, 'were not saved: the engine refused them:', why);
      var refused = new Error('The needs of ' + who + ' were not saved: ' + why);
      refused.notSaved = true;
      throw refused;
    }
  }

  /*
    WHERE THE READING IS HEADING, ON EVERY RECORD WRITTEN (#6479).

    Patrick, 7 December: "the indicator is either completly wrong so fucking
    behind and I keep saying make it all live". The HUD drew the reading the
    server last wrote, and the server writes it when something changes or at
    the 20 second tick. Between writes the meter was moving and the screen
    was not: at a fire the number jumped every 20 seconds, and in between a
    change the server had already taken (a step out of the rain, a coat put
    on) showed nothing at all.

    So every record carries the target the reading is moving toward from
    this moment and the two half lives, warming and cooling, and the HUD
    runs the same curve itself, frame by frame, from when the record
    reached it (hudScript). Each write starts it again from the server's
    own reading, so the screen never drifts from the server by more than
    the time since the last one. Somebody whose meter does not move (in
    creation, god mode) heads nowhere. read() drops these fields: they are
    worked out afresh here.

    AND THE FIRE IS MEASURED ON SCREEN, EVERY FRAME. Patrick, 7 December:
    "Are we able to make it fully live instead of every second". The server
    measures the fire every second (fireTick), and a second is a step you
    can see while walking up to one. So a record near a fire also carries
    the fires around the person (firesAround) and the target at every
    NEEDS.fire.step of distance from one (fireCurve), worked out here by
    warmthTarget itself, and the HUD reads how far the nearest of them is
    from where the game draws you each frame and follows the curve between
    those steps. The server still keeps the meter: the HUD only draws where
    the server's own numbers say it is going.
  */
  function heading(actorId, n) {
    var to = Number(n.temp), warm = 0, cool = 0, fires = [], near = [];
    try {
      if (!n.creating && isFinite(to) && !ignoresNeeds(actorId)) {
        // Off saved records only: a write is no place to make a character
        // record that is not there (#6734), and a staff change writes too.
        var target = warmthTarget(actorId, n, true);
        warm = halfLife(0, 1, 1) * 60000;
        cool = halfLife(1, 0, outdoorCooling(actorId, n)) * 60000;
        fires = firesAround(actorId);
        if (fires.length) { near = fireCurve(actorId, n); }
        to = target;
      }
    } catch (e) { to = Number(n.temp); warm = 0; cool = 0; fires = []; near = []; }
    n.tempTo = to;
    n.tempWarm = warm;
    n.tempCool = cool;
    n.tempFires = fires;
    n.tempNear = near;
    n.tempStep = near.length ? NEEDS.fire.step : 0;
  }

  /*
    The target at every NEEDS.fire.step from a fire, nearest first, out to
    reach, where a fire is worth nothing and the last entry is the target
    with no fire at all. Whatever else the target holds (the place, the
    weather, the clothes, a burn, a meal) is in every entry, because each
    is warmthTarget with only the distance changed.
  */
  function fireCurve(actorId, n) {
    var keep = n.fire, out = [];
    var step = NEEDS.fire.step, reach = NEEDS.fire.reach || 1;
    try {
      for (var d = 0; d <= reach; d += step) {
        n.fire = d;
        out.push(Math.round(warmthTarget(actorId, n, true) * 100) / 100);
      }
    } finally { n.fire = keep; }
    return out;
  }

  /*
    An explicit testing change brings every meter to the same clock, overrides
    one value, and commits once. Existing malformed meters are refused rather
    than silently replaced by read()'s compatibility defaults. Only a genuinely
    absent record is initialized, because the caller explicitly asked to set it.
  */
  function setForTesting(actorId, key, value) {
    if (['food', 'drink', 'rest', 'temp'].indexOf(key) === -1 ||
        typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
      return { ok: false, why: 'Choose a needs value from 0 to 100.' };
    }
    if (inCreation(actorId)) { return { ok: false, why: 'Finish creating your character before changing needs.' }; }
    var raw;
    try { raw = mp.get(actorId, NEEDS_PROPERTY); }
    catch (e) { return { ok: false, why: 'The server could not read those needs. Nothing changed.' }; }
    var now = Date.now();
    if (raw === undefined || raw === null) { raw = fresh(); raw.at = now; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
        ['food', 'drink', 'rest', 'temp'].some(function (meter) {
          return typeof raw[meter] !== 'number' || !Number.isFinite(raw[meter]) || raw[meter] < 0 || raw[meter] > 100;
        }) || typeof raw.at !== 'number' || !Number.isFinite(raw.at) || raw.at <= 0 || raw.at > now) {
      return { ok: false, why: 'The saved needs are invalid or unavailable. Nothing changed.' };
    }
    var normalized = normalizedNeeds(raw), arriving = !here[actorId] && onlineNow(actorId);
    var projected;
    try {
      var api = g.__thornswoodNeeds;
      projected = api && api.ignoresNeeds && api.ignoresNeeds(actorId)
        ? { needs: normalized, changed: false }
        : projectNeeds(normalized, now, arriving, projectionEnvironment(actorId, true));
    }
    catch (e) { return { ok: false, why: 'The server could not read the needs context. Nothing changed.' }; }
    // Preserve metadata this operation did not change, including fields added
    // by another module. Apply exactly the canonical elapsed-time changes.
    var next = Object.assign({}, raw);
    Object.keys(projected.needs).forEach(function (field) {
      if (JSON.stringify(projected.needs[field]) !== JSON.stringify(normalized[field])) {
        next[field] = projected.needs[field];
      }
    });
    next[key] = value;
    next.at = now;
    try { write(actorId, next); }
    catch (e) { return { ok: false, why: 'The server could not save those needs. Nothing changed.' }; }
    if (arriving) { here[actorId] = true; }
    /* Character refresh asks settle/view again. During this synchronous
       delivery it must see the committed snapshot, not charge a few more
       milliseconds and produce a second authoritative needs write. */
    testingSnapshot[actorId] = next;
    try {
      projectionEffects(actorId, projected, true);
      pushEffects(actorId, true);
    } finally { delete testingSnapshot[actorId]; }
    return { ok: true, from: raw[key], to: value };
  }

  /*
    Whether somebody is still making their character. The chargen block's own
    answer, through the global the way the character block reaches it, and no
    answer counts as not in creation, so a missing block never freezes anybody.
  */
  function inCreation(actorId) {
    try {
      var c = g.__thornswoodChargen;
      return !!(c && c.inCreation && c.inCreation(actorId));
    } catch (e) { return false; }
  }

  /*
    WHO HAS COME INTO THE WORLD SINCE THEY LAST LEFT IT (#1606).

    The first settle after somebody comes online is their arrival, and the
    arrival is where a night in a bed is counted (arrived, below). Every
    reader of the meters goes through settle, whichever of them comes first
    after a login: the client's first /place, the K panel, the beds' first
    sight, this block's own tick. So settle is the one place that always sees
    the arrival before anything else has moved the clock on.

    here holds everybody settled since they came online. The tick takes out
    whoever is no longer online, so their next settle is an arrival again. It
    is on globalThis, so a hot reload is not an arrival, and whoever is online
    when this block first loads has already arrived.
  */
  if (!g.__thornswoodNeedsHere) {
    var already = {};
    // No list at all is a cold start, and nobody is online at a cold start.
    var on = [];
    try { on = mp.get(0, 'onlinePlayers') || []; } catch (e) { on = []; }
    for (var oi = 0; oi < on.length; oi++) { already[on[oi]] = true; }
    g.__thornswoodNeedsHere = already;
  }
  var here = g.__thornswoodNeedsHere;

  function onlineNow(actorId) {
    try { return (mp.get(0, 'onlinePlayers') || []).indexOf(actorId) !== -1; } catch (e) { return false; }
  }

  /*
    Bring a character's meters up to now, and answer them.

    Everything is worked out from ELAPSED REAL TIME rather than ticked, so a
    server restart, a slow tick or somebody logging back in after a day all
    land on the same number. The tick below only exists to make the change
    visible and to notice a band crossing; the arithmetic does not need it.
  */
  var testingSnapshot = {};
  function settle(actorId, now) {
    if (testingSnapshot[actorId]) { return Object.assign({}, testingSnapshot[actorId]); }
    now = now || Date.now();
    var n = read(actorId);
    // Pausing the clock at its source preserves the actual meters. It does
    // not fill them, and disabling the mode cannot charge the skipped time.
    if (ignoresNeeds(actorId)) {
      if (!n) { n = fresh(); }
      n.at = now;
      write(actorId, n);
      counted(actorId);
      return n;
    }
    var arriving = !here[actorId] && onlineNow(actorId);
    if (arriving) { here[actorId] = true; }
    /*
      IN CREATION NOTHING MOVES, AND THE CLOCK IS MOVED ON WITH IT.

      Patrick, 24 September, over a tester in the hall with the bars at 96,
      91 and 99 and Temp at 58 while the K panel was still asking for a home:
      "needs menu shouldnt show or be actuive during creation". So a character
      in creation keeps the values they had: no drain, no warming or cooling,
      and no band to report because nothing crosses one.

      at is still brought up to now, which is the half that matters. Every
      number here is worked from elapsed time, so leaving at behind would
      charge the whole of creation in one go on the first settle after it.
      The first settle after the home is picked starts the meters from the
      last one here, whether or not they ever reconnect in between.

      creating rides on the property so the HUD takes the bars off. read()
      drops it, so it is written only while this is true.
    */
    if (inCreation(actorId)) {
      if (!n) { n = fresh(); }
      n.at = now;
      n.creating = true;
      write(actorId, n);
      counted(actorId);
      return n;
    }
    if (!n) { n = fresh(); write(actorId, n); counted(actorId); return n; }

    var projected = projectNeeds(n, now, arriving, projectionEnvironment(actorId));
    // Saved before anything leans on it (#5999): a write the engine refuses
    // goes up from here, with the time still unbanked and nothing said.
    // Older records lack the horse's share. An exemption can also end
    // before any time has passed on the meters (#8843).
    if (projected.changed || n.mountStorm !== mountStorm(actorId, n)) {
      write(actorId, projected.needs);
    }
    // The time up to now is banked in what was worn; from now on, what is.
    counted(actorId);
    /*
      WHAT THE TIME AWAY DID, SAID ONCE AN ARRIVAL (#6590). A tester came back
      on main with Rest still at 24 and nothing on the server could say why:
      how long they were away, what they logged out on, and the meters before
      and after were never written down. The logging out table (exhaustion.md)
      gives 24 back as 24 for anybody who logged out on their feet or a seat,
      and Rest 100 for a night in a bed that gives one. This line tells the two
      apart.
    */
    if (arriving) {
      var after = projected.needs;
      nlog(actorId.toString(16), 'back after', Math.round(Math.max(0, now - n.at) / 60000) + 'm,',
           'logged out on', (n.resting || 'their feet') + ':',
           'rest', Math.round(n.rest), '->', Math.round(after.rest) + ',',
           'hunger', Math.round(n.food), '->', Math.round(after.food) + ',',
           'thirst', Math.round(n.drink), '->', Math.round(after.drink),
           projected.slept ? '(a night slept)' : '(no night given)');
    }
    if (projected.changed) { projectionEffects(actorId, projected); }
    return projected.needs;
  }

  /*
    Stage the existing elapsed-time calculation without saving needs or sending
    effects. The supplied environment owns all outside reads: the ordinary
    path retains its existing character migration and bard-cache behavior.
    Callers preparing a staff change must supply read-only context instead.
    Helpers are asked at their original points, including warmth after crashes.
    The input stays untouched; event flags are delivered only after a save.
  */
  function projectNeeds(before, now, arriving, environment) {
    var n = Object.assign({}, before);
    // The first settle after a pause starts the survival clocks at this reading.
    var pausedInterval = SURVIVAL_PAUSED || n.survivalPaused;
    n.survivalPaused = SURVIVAL_PAUSED;
    var away = now - n.at;
    var hours = (now - n.at) / 3600000;
    if (hours <= 0) { return { needs: n, changed: false }; }
    // A session that has been away for a week does not starve to death twice
    // over; the meters bottom out at 0 anyway, and this keeps the arithmetic
    // sane for anything that reads the difference.
    if (hours > 48) { hours = 48; }

    if (!pausedInterval) {
      /*
        HOW MUCH OF THE CLOCK THE TIME AWAY COSTS, by where they logged out
        (#2246): NEEDS.away's drain and floor, on an arrival only. Nothing in a
        bed indoors, half the clock and never under 25 anywhere else.
      */
      var gone = arriving ? awayRow(n.resting) : null;
      var share = gone ? Number(gone.drain) : 1;
      if (!(share >= 0)) { share = 1; }
      var floor = gone ? clamp(Number(gone.floor) || 0) : 0;

      /*
        THE COLD BAND SPEEDS BOTH CLOCKS (#1382), at the band the meter is in
        as this stretch starts. Not on an arrival: the time away was not spent
        standing in that cold.
      */
      var chillBand = tempBand(n.temp);
      var chill = (!arriving && chillBand && chillBand.cold)
        ? (Number(NEEDS.coldDrain[chillBand.name]) || 1) : 1;
      n.food = awayDrain(n.food, NEEDS.drain.food * hours * share * chill, floor);
      n.drink = awayDrain(n.drink, NEEDS.drain.drink * hours * share * chill, floor);

      var restRate = NEEDS.drain.rest;
      if (n.worked && (now - n.worked) < NEEDS.workFor) {
        restRate = restRate * environment.workMultiplier();
      }
      /*
        THE TIME AWAY GAINS NO REST (#1764). On an arrival n.resting is still
        the place they logged out on, and nobody comes back into the world
        sitting or lying down (#1734), so that place was not true while they
        were gone: exhaustion.md, "You are resting only while the place is
        true". Until #1764 the whole time away gained that place's rate, so a
        chair or a bedroll on the road filled rest the way only the logout fill
        may. The time away drains; the fill for the beds that give it is
        arrived(), below, and the beds' first sight of them gets them up.
      */
      var gain = arriving ? 0 : environment.restingGain(n);
      /*
        A DRUG HOLDS THE REST DRAIN AT ZERO while its window lasts (#1382), for
        the part of this stretch before drugUntil. Resting still gains.
      */
      var held = 0;
      if (n.drugUntil > n.at) { held = Math.min(hours, (Math.min(now, n.drugUntil) - n.at) / 3600000); }
      /*
        A TEA HOLDS IT AT HALF (#1382) for the part of the stretch before
        teaUntil that the drug has not already held at zero. Both windows run
        from n.at, so the drug's part is the first part of the tea's.
      */
      var steeped = 0;
      if (n.teaUntil > n.at) { steeped = Math.min(hours, (Math.min(now, n.teaUntil) - n.at) / 3600000); }
      held += Math.max(0, steeped - held) * NEEDS.tea.share;
      var drained = Math.max(0, hours - held);
      n.rest = gone ? awayDrain(n.rest, restRate * share * drained, floor)
                    : clamp(n.rest + gain * hours - restRate * share * drained);
    }

    // The window over: the crash, once for every dose that added one.
    var pulled = false;
    if (n.drugCrash > 0 && now >= n.drugUntil) {
      if (!pausedInterval) {
        n.rest = clamp(n.rest - NEEDS.drug.crashRest * n.drugCrash);
        n.food = clamp(n.food - NEEDS.drug.crashFood * n.drugCrash);
      }
      /*
        AND WITHDRAWAL, when the last dose was the third or more in a day
        (#3153, NEEDS.drug.withdrawal). From the window's end, or from the way
        back in for somebody whose window ended while they were away, as a
        hangover is.
      */
      var W = NEEDS.drug.withdrawal;
      if (usesOfDay(n.doses) >= W.uses) {
        var wasPulled = n.withdrawalUntil > now;
        var pullFrom = arriving ? now : n.drugUntil;
        n.withdrawalUntil = Math.max(n.withdrawalUntil, pullFrom + W.minutes * 60000);
        pulled = !wasPulled && n.withdrawalUntil > now;
      }
      n.drugCrash = 0;
      n.drugUntil = 0;
    }
    if (n.teaCrash > 0 && now >= n.teaUntil) {
      if (!pausedInterval) { n.rest = clamp(n.rest - NEEDS.tea.crashRest * n.teaCrash); }
      n.teaCrash = 0;
      n.teaUntil = 0;
    }

    /*
      Temperature moves TOWARD where you are, rather than only falling.

      An exponential approach rather than a straight line, so it is quick when
      you are far from the target and settles rather than overshooting: step
      the remaining distance by a fraction of an hour's worth of warmth. Walk
      indoors out of a blizzard and most of the cold is gone in a few minutes;
      stand in the snow and you keep sliding toward freezing without ever
      quite arriving, which is the right shape for something you are supposed
      to be able to endure for a while.
    */
    /*
      WARMING IS FAST AND COOLING IS NOT, and which one this is decides the
      half life. See the two numbers in NEEDS: a fire warms you in seconds and
      a cold night takes you slowly, and at one shared three minute half life
      standing in a fire moved the meter barely a point in ten seconds, which
      is the whole of "fire is still not changing temp".
    */
    /*
      THE TIME AWAY MOVES NO TEMPERATURE (#3154). On an arrival the place in
      n is still the one they logged out in, and they were not standing in it
      while they were gone: the same reason the cold band above does not
      speed the clocks for the time away, and the time away gains no rest
      (#1764). Until this, the whole time away was settled toward that place,
      so somebody who logged out at 45 in the snow at night came back six
      hours later at 10, freezing, with the cold band on both clocks and the
      chill's hour already counting (game\tests\test-3154-login-restore.js). They
      come back at the temperature they left with, and it moves from there
      toward wherever they stand now, from their game's first /place.
    */
    if (!arriving) {
      var end = n.at + hours * 3600000;
      var fireFrom = Number(environment.burningFrom) || 0;
      var fireEnd = Number(environment.burningUntil) || 0;
      var cursor = n.at;
      function temperatureTo(until, onFire) {
        var target = environment.warmthTarget(n, onFire);
        var coolingShare = target > n.temp ? 1 : environment.outdoorCooling(n);
        approachTemperature(n, target, until - cursor, coolingShare);
        cursor = until;
      }
      // The environment supplies the interval. No runtime state is read by
      // projection, and a refused pre-fire save cannot heat earlier time.
      if (fireFrom > cursor) { temperatureTo(Math.min(end, fireFrom), false); }
      if (cursor < end && fireFrom <= cursor && fireEnd > cursor) { temperatureTo(Math.min(end, fireEnd), true); }
      if (cursor < end) { temperatureTo(end, false); }
      // The time at a fire dried them faster (#6479).
      driedBy(n, end - n.at);
    }

    // A night in a bed, on top of the time away settled above (#1606).
    var slept = arriving && !pausedInterval ? arrived(n, away) : '';
    var hungBefore = n.hangoverUntil > now;
    /*
      DRUNK WEARS OFF INTO A HANGOVER (#3153). n.drunk is still what the last
      settle wrote, so drunk then and not now is the 45 minutes passing. In
      the world the hangover runs from the moment they passed; for somebody
      who left drunk, from the way back in, because a hangover is felt in the
      world. A night's sleep ends being drunk (drink.md: "until you sleep")
      and sleeps the hangover off, one already running as well.
    */
    if (slept) { n.hangoverUntil = 0; n.ale = 0; }
    else if (n.drunk && !drunkNow(n, now)) {
      var soberAt = arriving ? now : n.aleAt + NEEDS.ale.sober * 60000;
      n.hangoverUntil = Math.max(n.hangoverUntil, soberAt + NEEDS.ale.hangoverMinutes * 60000);
    }
    n.drunk = drunkNow(n, now);
    var hung = n.hangoverUntil > now;
    n.look = lookNow(n, now);
    // High while a drug's window is open (#3143); the crash above closes it.
    n.drugged = n.drugUntil > now;

    n.at = now;
    return { needs: n, changed: true, hungBefore: hungBefore,
             hung: hung, pulled: pulled, slept: slept };
  }

  function projectionEnvironment(actorId, savedOnly) {
    var fireEnd = burningUntil(actorId, savedOnly);
    return {
      workMultiplier: function () { return workMultiplier(actorId, savedOnly); },
      restingGain: function (n) { return restingGain(actorId, n, savedOnly); },
      warmthTarget: function (n, onFire) { return warmthTarget(actorId, n, savedOnly, onFire ? NEEDS.fire.at : 0); },
      burningFrom: fireEnd ? burnStarts[actorId] : 0,
      burningUntil: fireEnd,
      outdoorCooling: function (n) { return outdoorCooling(actorId, n); }
    };
  }

  function projectionEffects(actorId, projected, savedOnly) {
    var hungBefore = projected.hungBefore, hung = projected.hung;
    var pulled = projected.pulled, slept = projected.slept;
    // A hangover starting or ending changes what there is to tend (#1382),
    // and what the character pays (effects reads it).
    if (hungBefore !== hung) {
      pushEffects(actorId, savedOnly);
      hangoverCare(actorId);
      if (hung) { notify(actorId, NEEDS.ale.hungLine); say(actorId, NEEDS.ale.hungLine); }
    }
    if (pulled) {
      pushEffects(actorId, savedOnly);
      notify(actorId, NEEDS.drug.withdrawal.line);
      say(actorId, NEEDS.drug.withdrawal.line);
    }
    if (slept) {
      /*
        Up, in the beds' book as well, so the property block does not go on
        counting them as lying in the bed they woke in. And the bands the
        night moved reach the character, the way a crossing does.
      */
      var beds = g.__thornswoodBeds;
      if (beds && beds.off) { beds.off(actorId); }
      pushEffects(actorId, savedOnly);
      notify(actorId, slept);
      say(actorId, slept);
    }
  }

  /*
    Where the temperature is heading, once what they are wearing is counted.

    Patrick, 23 September: "also clothing should affect temperature depening on
    what clothes and if you are weaing them no clothes should equal colder some
    clothes/armor should be hotter than others etc".

    The place gives a raw target for somebody in everyday clothes and what
    they have on moves it by what it is worth against those (#6479, see
    NEEDS.wear): the snow's 16 is 6 bare and 38 in fur head to toe, before
    the weather, which is cold and survivable, which is what fur is for.

    IT CUTS BOTH WAYS ON PURPOSE. At a forge warm clothes push the target
    HIGHER, so the best thing to wear in a blizzard is the worst thing to
    wear at a smelter and there is no outfit that wins everywhere. That is
    NEEDS.wear.heat.
  */
  /*
    Out under the province's sky. A worldspace with coordinates of its own
    (Blackreach, the Soul Cairn, Sovngarde and the rest) has no season
    (#4319): the season block's seasonHere says which.
  */
  function underSeason(actorId, n) {
    if (!n || n.place === 'indoors' || n.roof) { return false; }
    if (!(n.place === 'outdoors' || n.place === 'rain' || n.place === 'snow' ||
          n.place === 'water' || n.place === 'shallow')) { return false; }
    var S = g.__thornswoodSeason;
    return !(S && S.seasonHere) || S.seasonHere(actorId);
  }

  function outdoorSeason(actorId, n) {
    if (!underSeason(actorId, n)) { return 0; }
    var S = g.__thornswoodSeason;
    if (!S || !S.outdoorShift) { return 0; }
    return Number(S.outdoorShift(Date.now())) || 0;
  }

  /*
    How much faster the meter cools than the written half life, in the same
    places the season shifts the target (#3144): 1.25 in winter out under the
    sky, 1 everywhere and every season else.
  */
  function outdoorCooling(actorId, n) {
    if (!underSeason(actorId, n)) { return 1; }
    var S = g.__thornswoodSeason;
    if (!S || !S.coolingShare) { return 1; }
    var share = Number(S.coolingShare(Date.now()));
    return share > 0 ? share : 1;
  }

  /*
    What the place is worth, with the wet still on you (#1382). The place
    alone answered until this, so a roof dried you the moment the client said
    you were under one. For 3 minutes after leaving the rain or the water,
    the place moves from what the wet place was worth to what this one is,
    in a straight line. Only ever colder: walking out of the water onto snow
    is the snow.
  */
  function wetPlaceWorth(n, worth) {
    if (!n || !n.wetFrom || typeof n.wetPlace !== 'number') { return worth; }
    if (wetNow(n)) { return worth; }
    var span = NEEDS.wetMinutes * 60000;
    var left = 1 - (Date.now() - n.wetFrom) / span;
    if (!(left > 0) || n.wetPlace >= worth) { return worth; }
    if (left > 1) { left = 1; }
    return worth + (n.wetPlace - worth) * left;
  }

  /* The half life toward target from temp, in minutes, winter cooling in. */
  function halfLife(temp, target, coolingShare) {
    return target > temp ? (NEEDS.settleWarmMinutes || NEEDS.settleMinutes)
      : NEEDS.settleMinutes / (coolingShare || 1);
  }

  function approachTemperature(n, target, ms, coolingShare) {
    // The same documented half-gap curve, including winter cooling.
    var half = halfLife(n.temp, target, coolingShare);
    var k = Math.min(1, 1 - Math.pow(0.5, ms / (half * 60000)));
    if (k > 0) { n.temp = clamp(n.temp + (target - n.temp) * k); }
  }

  function warmthTarget(actorId, n, savedOnly, bodyFireWorth) {
    var raw = NEEDS.place[placeWord(n)];
    var known = typeof raw === 'number';
    if (!known) { raw = NEEDS.comfort; }
    raw = wetPlaceWorth(n, raw);
    raw = raw + outdoorSeason(actorId, n) + weathered(actorId, n) + fireWarmth(n, actorId, savedOnly, bodyFireWorth) + waterKind(actorId, n);
    // What is worn, against everyday clothes, wherever this is (#6479). An
    // unknown place is comfortable whatever is on.
    if (known) { raw = dressedFor(raw, wornWorth(actorId, n) - everyday()); }
    // Moving, working, standing still, and a drink's heat (#6479).
    raw = raw + activityWorth(actorId, n) + drinkWarmth(n);
    if (raw < 0) { raw = 0; }
    if (raw > 100) { raw = 100; }
    return mealWarmed(n, raw);
  }

  /*
    A target for somebody in everyday clothes, moved by `extra` degrees of
    clothing more or less than those (#6479). Less is colder anywhere. More
    counts in full up to comfortable and at NEEDS.wear.heat past it, so the
    same furs that keep the snow off make a forge hotter and an inn warm,
    not an oven.
  */
  function dressedFor(target, extra) {
    if (!(extra > 0)) { return target + (extra || 0); }
    var c = NEEDS.comfort, heat = NEEDS.wear.heat;
    if (target >= c) { return target + extra * heat; }
    if (target + extra <= c) { return target + extra; }
    return c + (target + extra - c) * heat;
  }

  /*
    The place as it counts, with a tent over you (NEEDS.tent): the client's
    word is rain, and under the canvas that is the open air. And whether a
    place, so counted, is a wet one.
  */
  function underTent(kind, tent) { return (tent && kind === 'rain') ? 'outdoors' : kind; }
  function placeWord(n) { return n ? underTent(n.place, n.tent) : ''; }
  function wetNow(n) { return !!(n && NEEDS.wetPlaces[placeWord(n)]); }

  /*
    How wet somebody still is, 1 in the rain or the water, falling to 0
    across the wet minutes after (NEEDS.wetWear).
  */
  function wetness(n) {
    if (!n) { return 0; }
    if (wetNow(n)) { return 1; }
    if (!n.wetFrom) { return 0; }
    var left = 1 - (Date.now() - n.wetFrom) / (NEEDS.wetMinutes * 60000);
    return left > 1 ? 1 : (left > 0 ? left : 0);
  }

  /* What is worn, in degrees, with the wet taken off it (NEEDS.wetWear). */
  function wornWorth(actorId, n) {
    return wearCounted(actorId).worth * (1 - NEEDS.wetWear.clothes * wetness(n));
  }

  /*
    THE WET GOES FASTER AT A FIRE (NEEDS.wetWear.fireDries): `ms` spent
    at distance n.fire takes the wet minutes on by that much more.
  */
  function driedBy(n, ms) {
    if (!n || !n.wetFrom || wetNow(n) || !(ms > 0)) { return; }
    var d = Number(n.fire), reach = NEEDS.fire.reach || 1;
    if (!isFinite(d) || d < 0 || d >= reach) { return; }
    n.wetFrom -= ms * (NEEDS.wetWear.fireDries - 1) * (1 - d / reach);
  }

  /*
    What moving is worth right now (NEEDS.activity): the band fireTick last
    measured, and work straight off the record so a swing counts the moment
    it is written.
  */
  var movedOf = {};   // actorId -> { pos, cell, stillSince, band }

  function activityBand(actorId, n) {
    if (n && n.worked && (Date.now() - n.worked) < NEEDS.workFor) { return 'work'; }
    var m = movedOf[actorId];
    return m ? m.band : '';
  }

  function activityWorth(actorId, n) {
    var band = activityBand(actorId, n), A = NEEDS.activity;
    if (band === 'run') { return A.run; }
    if (band === 'work') { return A.work; }
    if (band === 'still' && n && !n.roof && !n.tent) { return A.still; }
    return 0;
  }

  /* A tea's heat and an ale's (NEEDS.drinkWarm), off the clocks they keep. */
  function drinkWarmth(n) {
    if (!n) { return 0; }
    var W = NEEDS.drinkWarm, now = Date.now(), out = 0;
    if (n.teaUntil > 0) {
      var since = now - (n.teaUntil - NEEDS.tea.holdMinutes * 60000);
      if (since >= 0 && since < W.teaMinutes * 60000) { out += W.tea; }
    }
    if (typeof n.aleAt === 'number' && n.aleAt > 0) {
      var left = 1 - (now - n.aleAt) / (W.aleMinutes * 60000);
      if (left > 0 && left <= 1) { out += W.ale * left; }
    }
    return out;
  }

  /* What everyday clothes are worth: cloth on each NEEDS.wear.everyday part. */
  function everyday() {
    var w = 0;
    NEEDS.wear.everyday.forEach(function (part) { w += NEEDS.wear.perPart[part] || 0; });
    return w * NEEDS.wear.material.cloth * NEEDS.wear.degrees;
  }

  /*
    A WARMING MEAL (#2682): the target itself is NEEDS.mealHelp.warm degrees
    warmer while the help lasts, after the clothes, so it is the same 4
    degrees whatever somebody is wearing, as food.md says.
  */
  function mealWarmed(n, target) {
    if (!n || n.mealHelp !== 'warm' || !(Date.now() < (Number(n.mealHelpUntil) || 0))) { return target; }
    var out = target + NEEDS.mealHelp.warm * helpStrength(n);
    if (out > 100) { out = 100; }
    return out;
  }

  /*
    Everything else about where somebody is standing, as one number of degrees
    on or off the place's own target.

    Patrick, 23 September: "the temp should also account for wind and all other
    weather reelated and environment factors".

    FOUR THINGS, AND NONE OF THEM APPLY UNDER A ROOF. A roof is the whole point
    of a roof: it is not windy indoors, it is not colder upstairs at night, and
    a building at the top of a mountain is a building. So the client reports
    whether there is one over you and this stops at the door. A campfire in a
    blizzard still gets the blizzard, because a campfire is not a roof, which
    is the case this shape exists for.

      wind    the weather's own WTHR wind speed, read out of the plugins into
              WEATHER. It is measured against the middle of this load order
              rather than against 255: see the note in Build-WeatherTable.js,
              where Cathedral Weathers sets a clear day to 150.
      sky     what kind of weather it is, off the same record, which is finer
              than the four the engine reports: cloudy is its own step.
      night   the game clock, which runs twenty times real time.
      height  the tundra is near zero, High Hrothgar is twelve thousand up and
              the Throat of the World is past twenty five.

    The sun is the one that goes the other way: a clear day with no roof over
    you is the only thing in here that adds.
  */
  /*
    What the nearest fire is worth from where you are standing.

    Patrick: "if I am further away or closer to a fire it slowly rises and
    lowers as I walk away from the fire". A straight line from NEEDS.fire.at at
    nothing to zero at reach; the settle curve on top of it is what makes the
    number on screen move rather than jump.

    A fire is not gated on the roof, because a campfire in a blizzard is the
    whole point of a campfire.
  */
  function nearbyFireWarmth(n, actorId, savedOnly) {
    if (!n) { return 0; }
    var d = Number(n.fire);
    if (!isFinite(d) || d < 0) { return 0; }
    var reach = NEEDS.fire.reach || 1;
    if (d >= reach) { return 0; }
    var at = (actorId && carverFire(actorId, savedOnly)) ? NEEDS.fire.master : NEEDS.fire.at;
    return at * (1 - (d / reach));
  }

  function burningUntil(actorId, savedOnly, identity) {
    if (!burning || !Object.prototype.hasOwnProperty.call(burning, actorId)) { return 0; }
    // A new profile, runtime or life can read needs before the burn tick.
    // Only the actor that reported the fire can bank its elapsed warmth.
    if ((identity || burnIdentity(actorId, savedOnly)) !== burnIdentities[actorId]) { return 0; }
    return burning[actorId] + NEEDS.burn.every * 3;
  }

  function fireWarmth(n, actorId, savedOnly, bodyFireWorth) {
    var body = bodyFireWorth === undefined ? (burningUntil(actorId) > Date.now() ? NEEDS.fire.at : 0) : bodyFireWorth;
    return Math.max(nearbyFireWarmth(n, actorId, savedOnly), body);
  }

  /*
    MASTER CARVER'S FIRE (#1398).

    docs/systems/professions/woodworker.md: fires and kilns a master
    woodworker builds or works are the hottest the warmth rules allow, 48 at
    your feet and still nothing at 300, where any other fire is 34.

    The server cannot see which fire is which: the client says only how far
    the nearest one is. So a fire is a Master Carver's while one is working
    it: a master woodworker who is within reach of a fire, and you within
    reach of them in the same cell. That is the master's own fire, the kiln
    they burn at, and whoever is standing at it with them. Nobody builds a
    fire in this world yet, so working one is the whole of it today.

    The perk is the progression block's own answer, held at master in the
    half somebody picked. Nothing loaded answers no, which is an ordinary fire.
  */
  function projectionCharacter(actorId, savedOnly) {
    var c = g.__thornswoodCharacter;
    if (!savedOnly) { return c && c.stateOf ? c.stateOf(actorId) : null; }
    var state = mp.get(actorId, (c && c.PROPERTY) || 'thornswoodCharacter');
    return state && typeof state === 'object' && state.v === 1 ? state : null;
  }

  function perkHeld(actorId, key, savedOnly) {
    var P = g.__thornswoodProgression;
    var C = g.__thornswoodCharacter;
    if (!P || !P.perks || !C || !C.stateOf) { return false; }
    try { return P.perks(projectionCharacter(actorId, savedOnly)).indexOf(key) !== -1; }
    catch (e) { if (savedOnly) { throw e; } return false; }
  }

  function carverFire(actorId, savedOnly) {
    if (perkHeld(actorId, 'mastercarver', savedOnly)) { return true; }
    var reach = NEEDS.fire.reach || 1;
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return false; }
    if (online.length < 2) { return false; }
    var here = null, cell = '';
    try {
      here = mp.get(actorId, 'pos');
      cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
    } catch (e) { return false; }
    if (!here || !cell) { return false; }
    for (var i = 0; i < online.length; i++) {
      var them = online[i];
      if (them === actorId) { continue; }
      try {
        if (String(mp.get(them, 'worldOrCellDesc') || '') !== cell) { continue; }
        var p = mp.get(them, 'pos');
        if (!p) { continue; }
        var dx = p[0] - here[0], dy = p[1] - here[1], dz = p[2] - here[2];
        if ((dx * dx + dy * dy + dz * dz) >= reach * reach) { continue; }
      } catch (e) { continue; }
      var theirs = read(them);
      if (!theirs || !(theirs.fire >= 0) || theirs.fire >= reach) { continue; }
      if (perkHeld(them, 'mastercarver', savedOnly)) { return true; }
    }
    return false;
  }

  /*
    What kind of water somebody is in, and what that is worth.

    Only ever asked of somebody who is actually in it, so a lava row costs
    nothing to anybody walking past a forge.

    THE CELL IS THE SERVER'S TO ANSWER. This is the one part of the
    temperature the client does not report: the water type is a WATR record on
    the cell and nothing in Skyrim Platform exposes it, while the server has
    held a cell descriptor for everybody online since the first day. WATERS is
    tools\waters.json flattened by its builder to cell-or-worldspace ->
    class, so this is one lookup and no resolution at all: the descriptors are
    compared as strings, the same shape worldOrCellDesc already answers in.
  */
  function waterKind(actorId, n) {
    if (!n || (n.place !== 'water' && n.place !== 'shallow')) { return 0; }
    var desc = '';
    try { desc = String(mp.get(actorId, 'worldOrCellDesc') || ''); } catch (e) { return 0; }
    if (!desc) { return 0; }
    var cls = '';
    try {
      if (typeof WATERS !== 'undefined' && WATERS && WATERS.items) {
        cls = WATERS.items[desc] || '';
      }
    } catch (e) { cls = ''; }
    if (!cls) { cls = 'deep'; }
    var worth = NEEDS.water[cls];
    return (typeof worth === 'number') ? worth : 0;
  }

  /*
    WALLS BREAK THE WIND (#6479). Patrick, 7 December, yes to "wind makes it
    colder, and a wall or a tent gives shelter from it". A roof stops all of
    it already (exposure). Inside a town, the game's own answer the bedroll
    uses (the furniture block's inTown, out of TOWN_CELLS), the walls and
    the houses let NEEDS.weather.townWind of it through. 1 anywhere else.
  */
  function shelterOf(actorId) {
    var F = g.__thornswoodFurniture;
    if (!F || !F.inTown) { return 1; }
    var world = '', pos = null;
    try {
      world = String(mp.get(actorId, 'worldOrCellDesc') || '');
      pos = mp.get(actorId, 'pos');
    } catch (e) { return 1; }
    if (!world || !Array.isArray(pos)) { return 1; }
    return F.inTown(world, pos) ? NEEDS.weather.townWind : 1;
  }

  function exposure(n, windShare) {
    if (!n || n.roof) { return 0; }
    if (typeof windShare !== 'number') { windShare = 1; }
    // Under a tent nothing blows or falls on you (NEEDS.tent).
    var row = n.tent ? null : weatherRow(n.sky);
    var off = 0;

    // Wind, above the middle of the table and up to the windiest thing in it.
    if (row && WEATHER && WEATHER.most > WEATHER.mid) {
      var over = (row.w - WEATHER.mid) / (WEATHER.most - WEATHER.mid);
      if (over > 0) {
        off -= Math.min(1, over) * NEEDS.weather.wind * windShare;
      }
    }

    // What is falling on you. The bits are 1 pleasant, 2 cloudy, 4 rainy,
    // 8 snow, and the aurora bit on top of any of them is ignored.
    if (row) {
      if (row.k & 8) { off -= NEEDS.weather.snow; }
      else if (row.k & 4) { off -= NEEDS.weather.rain; }
      else if (row.k & 2) { off -= NEEDS.weather.cloud; }
      else if ((row.k & 1) && !n.night) { off += NEEDS.weather.sun; }
    }

    if (n.night) { off -= NEEDS.weather.night; }

    var high = Number(n.high) || 0;
    if (high > NEEDS.weather.highFrom) {
      var up = ((high - NEEDS.weather.highFrom) / 1000) * NEEDS.weather.highPer1000;
      off -= Math.min(NEEDS.weather.highMost, up);
    }
    return off;
  }

  /*
    The weather the client is standing in, out of the table.

    WEATHER is tools\weather.json, installed into this file by
    tools\Build-WeatherTable.js: 117 weathers with a wind speed and a
    classification, read off the WTHR records of the whole load order.
    Descriptors, resolved through idOf once, the same as the warmth table.
  */
  var skyIndex = null;

  function weatherRow(desc) {
    if (!desc) { return null; }
    if (!skyIndex) {
      skyIndex = {};
      var table = null;
      try {
        table = (typeof WEATHER !== 'undefined' && WEATHER && WEATHER.items)
          ? WEATHER.items : null;
      } catch (e) { table = null; }
      var n = 0;
      if (table) {
        for (var d in table) {
          if (!Object.prototype.hasOwnProperty.call(table, d)) { continue; }
          var id = 0;
          try { id = idOf(d); } catch (e) { id = 0; }
          if (id) { skyIndex[descOfForm(id).toLowerCase()] = table[d]; n++; }
        }
      }
      nlog('weather: ' + n + ' resolved in this load order');
    }
    return skyIndex[String(desc).toLowerCase()] || null;
  }

  /*
    What each wearable is made of and what it covers, for wearing().

    WARMTH is tools\warmth.json, built by tools\Build-WarmthTable.js out of the
    ARMO records of the whole load order: what each wearable is made of and
    what it covers. Descriptors, like every other table in this file, so it is
    resolved to the numbers the running game uses once and then kept.

    TWO PIECES OVER THE SAME SKIN DO NOT ADD UP: each part counts once, by
    the warmest piece on it (#6479), so a hood under a helmet is the helmet.
    Different parts do, which is what makes two pieces warmer than one.
  */
  var wearIndex = null;

  /*
    WHAT A THING IS WHEN SOMEBODY SWALLOWS IT.

    tools\food.json, built by tools\Build-FoodTable.js out of the ALCH
    records of the whole load order: food, drink or ale. Descriptors, like
    every other table here, resolved once to the ids the running game uses.

    An unlisted thing is food, which is the same shape as the rest of this
    file: a mod adding a pie nobody classified is a small meal rather than
    nothing at all.
  */
  var foodIndex = null;
  var groupIndex = null;

  /*
    The group a record is in, out of FOOD_GROUPS, or ''. A group that is
    itself a kind (ale, drink, potion) moves the record to that kind: the
    Bee and Barb's mixed drinks, the Battle-Brew meads and Red Eagle's Rye
    are ale though their names carry no drink word, milk and juice are
    drink, and a record with the food flag put in potion is a potion.
  */
  function foodGroup(baseId) {
    if (!groupIndex) {
      groupIndex = {};
      var table = null;
      try {
        table = (typeof FOOD_GROUPS !== 'undefined' && FOOD_GROUPS && FOOD_GROUPS.items) ? FOOD_GROUPS.items : null;
      } catch (e) { table = null; }
      if (table) {
        for (var d in table) {
          if (!Object.prototype.hasOwnProperty.call(table, d)) { continue; }
          var id = 0;
          try { id = idOf(d); } catch (e) { id = 0; }
          if (id) { groupIndex[id] = table[d]; }
        }
      }
    }
    return groupIndex[quality().ordinaryDishOf[baseId] || baseId] || '';
  }

  // One key of FOOD_GROUPS, or null.
  function foodGroupsKey(key) {
    try {
      return (typeof FOOD_GROUPS !== 'undefined' && FOOD_GROUPS && FOOD_GROUPS[key] &&
              typeof FOOD_GROUPS[key] === 'object') ? FOOD_GROUPS[key] : null;
    } catch (e) { return null; }
  }

  /*
    WHETHER A FOOD'S OWN MAGIC IS TAKEN AWAY (#2682). Patrick, 18 October
    2026: vanilla food's extra magic effects go, except temperature ones, so
    alchemy matters more. FOOD_GROUPS.strip says which groups lose them and
    which records keep them. The engine scales a record's effects as a whole
    (EatItemEvent, eatItemScale). Thornswood-Last.esp removes the recovery
    effects from the foods that keep a temperature effect (#4612). The three
    frost foods that did were Capital Windhelm Expansion's, and left the
    collection with it on 20 December 2026 (#9569), so strip.keep is empty.
    Hunger and thirst come from this block's own numbers.
  */
  var stripIndex = null;

  function stripped(baseId) {
    if (!baseId) { return false; }
    if (!stripIndex) {
      stripIndex = { groups: {}, keep: {} };
      var s = foodGroupsKey('strip');
      if (s) {
        var gs = Array.isArray(s.groups) ? s.groups : [];
        for (var i = 0; i < gs.length; i++) { stripIndex.groups[String(gs[i])] = true; }
        var keep = (s.keep && typeof s.keep === 'object') ? s.keep : {};
        for (var d in keep) {
          if (!Object.prototype.hasOwnProperty.call(keep, d)) { continue; }
          var id = 0;
          try { id = idOf(d); } catch (e) { id = 0; }
          if (id) { stripIndex.keep[id] = true; }
        }
      }
    }
    if (stripIndex.keep[baseId]) { return false; }
    var grp = foodGroup(baseId);
    return !!grp && stripIndex.groups[grp] === true;
  }

  /*
    WHICH HELP A MEAL GIVES (#2682), out of FOOD_GROUPS.season: a seasoned
    dish's help is what its extra ingredient gives (season.extras), and any
    other meal's is its group's (season.plain: a soup warms). '' for none.
    season.dishes names each seasoned record the content plugin makes, with
    the plain dish it is made from and the extra that went in at the pot. It
    is empty until those records exist, and then only the plain help is live.
  */
  var MEAL_HELPS = ['warm', 'stamina', 'guard'];
  var seasonIndex = null;

  function mealHelpOf(baseId, group) {
    var s = foodGroupsKey('season');
    if (!seasonIndex) {
      seasonIndex = {};
      var dishes = (s && s.dishes && typeof s.dishes === 'object') ? s.dishes : {};
      var extras = (s && s.extras && typeof s.extras === 'object') ? s.extras : {};
      for (var d in dishes) {
        if (!Object.prototype.hasOwnProperty.call(dishes, d)) { continue; }
        var row = dishes[d];
        var help = (row && Object.prototype.hasOwnProperty.call(extras, row.extra)) ? extras[row.extra] : '';
        if (MEAL_HELPS.indexOf(help) === -1) { continue; }
        var id = 0;
        try { id = idOf(d); } catch (e) { id = 0; }
        if (id) { seasonIndex[id] = help; }
      }
    }
    var dish = quality().ordinaryDishOf[baseId] || baseId;
    if (dish && seasonIndex[dish]) { return seasonIndex[dish]; }
    if (group === 'feast') { return feastHelpOf(baseId); }
    var plain = (s && s.plain && typeof s.plain === 'object') ? s.plain : {};
    var byGroup = Object.prototype.hasOwnProperty.call(plain, group) ? plain[group] : '';
    return (MEAL_HELPS.indexOf(byGroup) !== -1) ? byGroup : '';
  }

  /*
    WHICH HELP A FEAST GIVES (#3152), out of FOOD_GROUPS.feasts, by the plain
    festival dish: its fine record gives the same help. '' for none.
  */
  var feastIndex = null;

  function feastHelpOf(baseId) {
    if (!feastIndex) {
      feastIndex = {};
      var f = foodGroupsKey('feasts') || {};
      for (var d in f) {
        if (!Object.prototype.hasOwnProperty.call(f, d) || MEAL_HELPS.indexOf(f[d]) === -1) { continue; }
        var id = 0;
        try { id = idOf(d); } catch (e) { id = 0; }
        if (id) { feastIndex[id] = f[d]; }
      }
    }
    var plainId = plainDishOf(baseId) || baseId;
    return feastIndex[plainId] || '';
  }

  // How strong the meal help on this record is: a feast's is doubled (#3152).
  function helpStrength(n) {
    return (n && n.mealFeast) ? NEEDS.mealHelp.feast.strength : 1;
  }

  /*
    Quality records pair every ordinary and fine Cook output with its base
    dish. Both retain the dish's food group and may restore health and
    stamina. A fine dish's meal help lasts longer. Built once, by id.
  */
  var qualityIndex = null;

  function quality() {
    if (!qualityIndex) {
      qualityIndex = { burnt: 0, fineOf: {}, fineDishOf: {}, cookedOf: {}, ordinaryDishOf: {} };
      var q = foodGroupsKey('quality');
      if (q) {
        try { qualityIndex.burnt = q.burnt ? (idOf(q.burnt) || 0) : 0; } catch (e) { qualityIndex.burnt = 0; }
        var fine = (q.fine && typeof q.fine === 'object') ? q.fine : {};
        for (var d in fine) {
          if (!Object.prototype.hasOwnProperty.call(fine, d)) { continue; }
          var plain = 0, made = 0;
          try { plain = idOf(d); made = idOf(fine[d]); } catch (e) { plain = 0; made = 0; }
          if (plain && made) { qualityIndex.fineOf[plain] = made; qualityIndex.fineDishOf[made] = plain; }
        }
        var cooked = typeof COOKED_DISHES === 'undefined' ? {} : COOKED_DISHES;
        for (var dish in cooked) {
          if (!Object.prototype.hasOwnProperty.call(cooked, dish)) { continue; }
          var original = 0, cookedId = 0;
          try { original = idOf(dish); cookedId = idOf(cooked[dish].toString(16) + ':Thornswood-Content.esp'); } catch (e) { original = 0; cookedId = 0; }
          if (original && cookedId && original !== cookedId) {
            qualityIndex.cookedOf[original] = cookedId;
            qualityIndex.ordinaryDishOf[cookedId] = original;
          }
        }
      }
    }
    return qualityIndex;
  }

  /** The burnt meal's id, or 0. */
  function burntMeal() { return quality().burnt; }
  /*
    The spoiled food record (#3163), FOOD_GROUPS.spoil.spoiled, or 0. Patrick,
    26 October 2026, C: eating it fills nothing and starts food sickness. See
    the spoilage block for why it is a record of its own.
  */
  var spoiledIdKept = -1;
  function spoiledFood() {
    if (spoiledIdKept < 0) {
      var sp = foodGroupsKey('spoil');
      spoiledIdKept = 0;
      try { spoiledIdKept = (sp && sp.spoiled) ? (idOf(sp.spoiled) || 0) : 0; } catch (e) { spoiledIdKept = 0; }
    }
    return spoiledIdKept;
  }
  /** The fine record of a plain dish, or 0 when the dish has none. */
  function fineOf(baseId) { return quality().fineOf[baseId] || 0; }
  /** True for a fine dish. */
  function isFine(baseId) { return !!quality().fineDishOf[baseId]; }

  function plainDishOf(baseId) {
    var q = quality();
    return q.ordinaryDishOf[baseId] || q.fineDishOf[baseId] || 0;
  }

  /*
    WHAT A COOK OF THIS DISH COMES OUT AS (#2906): the id the craft gives, by
    the cook's rank and one roll in [0, 1). A dish with no fine record is not
    a dish the quality is for (a tea, flour, a paste) and comes out as it is.
    Answers { baseId, quality } with quality 'burnt', 'plain' or 'fine'.
  */
  function cookedAs(plainId, rank, roll) {
    var fine = fineOf(plainId);
    var burnt = burntMeal();
    if (!fine || !burnt) { return { baseId: plainId, quality: 'plain' }; }
    var odds = NEEDS.cookQuality.odds[rank] || NEEDS.cookQuality.odds.novice;
    if (roll < odds.burnt) { return { baseId: burnt, quality: 'burnt' }; }
    if (roll < odds.burnt + odds.fine) { return { baseId: fine, quality: 'fine' }; }
    return { baseId: quality().cookedOf[plainId] || plainId, quality: 'plain' };
  }

  /*
    A BURNT MEAL WENT DOWN (#2906): stamina recovery -10% for 10 real
    minutes, food.md's row. It is not a meal's help and does not take one
    away: the warmth of the stew before it keeps its own clock.
  */
  function burntDown(actorId) {
    var n = settle(actorId);
    n.burntUntil = Date.now() + NEEDS.cookQuality.burnt.minutes * 60000;
    write(actorId, n);
    pushEffects(actorId);
  }

  /*
    A MEAL'S HELP LANDS (#2682). The latest meal's help is the one that
    counts. The disease guard is the injury block's (guarded(), #2684), so a
    guard clears the warmth or stamina kept here, and warmth or stamina takes
    the guard off through unguarded() where that block has it. feast is true
    for a feast (#3152): the guard is the injury block's feast row, and the
    warmth or stamina is doubled while it lasts. Answers the line to tell
    them, or '' when nothing landed.
  */
  function mealHelped(actorId, help, minutes, feast) {
    var H = g.__thornswoodHurt;
    var n = settle(actorId);
    var lasts = Number(minutes) > 0 ? Number(minutes) : NEEDS.mealHelp.minutes;
    if (help === 'guard') {
      if (!H || !H.guarded) { return ''; }
      n.mealHelp = '';
      n.mealHelpUntil = 0;
      n.mealFeast = false;
    } else {
      n.mealHelp = help;
      n.mealHelpUntil = Date.now() + lasts * 60000;
      n.mealFeast = !!feast;
    }
    // The needs record first, and the injury block's guard only once it is
    // saved (#5999): a refused write goes up before either help is changed.
    write(actorId, n);
    if (help === 'guard') { H.guarded(actorId, !!feast, lasts); }
    else if (H && H.unguarded) { H.unguarded(actorId); }
    pushEffects(actorId);
    return NEEDS.mealHelp.lines[help] || '';
  }

  function foodKind(baseId) {
    if (!foodIndex) {
      foodIndex = {};
      var table = null;
      try {
        table = (typeof FOODS !== 'undefined' && FOODS && FOODS.items) ? FOODS.items : null;
      } catch (e) { table = null; }
      var n = 0, missed = 0;
      if (table) {
        for (var d in table) {
          if (!Object.prototype.hasOwnProperty.call(table, d)) { continue; }
          var id = 0;
          try { id = idOf(d); } catch (e) { id = 0; }
          if (id) { foodIndex[id] = table[d].k; n++; } else { missed++; }
        }
      }
      nlog('food: ' + n + ' edible things resolved, ' + missed + ' not in this load order');
    }
    return foodIndex[baseId] || '';
  }

  /*
    Something was eaten or drunk in the game: eaten(), below consumed, from
    mp.onEatItem.
  */
  /*
    WHAT THIS POTION IS WORTH, by how many came before it in the window.
    Kept in memory: a window is a minute, and a restart inside it starts a
    new one, which is the generous side. Food and drink are 1, always.
  */
  var potionWindow = {};

  function isPotion(baseId) {
    if (!baseId) { return false; }
    if (baseId >= 0xff000000) { return true; }
    // The food groups move a record's kind (#1382): a record with the food
    // flag can be put in potion, and consumed() reads the group first too.
    var grouped = foodGroup(baseId);
    if (grouped) { return grouped === 'potion'; }
    return foodKind(baseId) === 'potion';
  }

  function consumeAnimation(baseId) {
    var kind = foodKind(baseId);
    if (kind === 'poison') { return ''; }
    if (isPotion(baseId)) { return 'IdleDrinkPotion'; }
    if (isWaterItem(baseId) || kind === 'drink' || kind === 'ale' ||
        foodGroup(baseId) === 'tea') { return 'idleDrinkingStandingStart'; }
    return kind === 'food' ? 'idleEatingStandingStart' : '';
  }

  function potionScale(actorId, baseId) {
    if (!isPotion(baseId)) { return 1; }
    var now = Date.now();
    var w = potionWindow[actorId];
    if (!w || now - w.from >= NEEDS.potion.windowSeconds * 1000) {
      w = potionWindow[actorId] = { from: now, n: 0 };
    }
    var scales = NEEDS.potion.scales;
    var scale = scales[Math.min(w.n, scales.length - 1)];
    w.n++;
    return scale;
  }

  /*
    HOW MUCH OF A SWALLOWED RECORD'S OWN MAGIC THE ENGINE APPLIES, asked by
    mp.onEatItem before the engine applies it. A food in FOOD_GROUPS.strip
    gets none of it (#2682); anything else is the potion window's answer,
    which is 1 for everything that is not a potion.
  */
  function effectScale(actorId, baseId) {
    if (stripped(baseId)) { return 0; }
    return potionScale(actorId, baseId);
  }

  /*
    A PROPERLY COOKED MEAL PUTS BACK SOME HEALTH AND STAMINA (#8082): the
    row's restore, a share of each bar, added to what the bars read now and
    never past full. Magicka is left as it is. Nobody who is dead or down is
    touched: a meal does not stand anybody up, a healing potion does (the
    injury block's swallowed). Answers whether a bar moved.
  */
  function mealRestored(actorId, restore) {
    var hurt = g.__thornswoodHurt;
    try {
      if (hurt && hurt.read) {
        var wounds = hurt.read(actorId);
        if (wounds && wounds.down) { return false; }
      }
      if (mp.get(actorId, 'isDead') === true) { return false; }
    } catch (e) { nlog('a meal\'s restore could not read the body:', e); return false; }
    var now = null;
    try { now = mp.get(actorId, 'percentages'); } catch (e) { now = null; }
    var bars = ['health', 'magicka', 'stamina'];
    if (!now || bars.some(function (k) { return typeof now[k] !== 'number' || !isFinite(now[k]); })) {
      nlog('a meal\'s restore found no bars to read for ' + actorId.toString(16));
      return false;
    }
    var next = {
      health: Math.min(1, now.health + Math.max(0, Number(restore.health) || 0)),
      magicka: now.magicka,
      stamina: Math.min(1, now.stamina + Math.max(0, Number(restore.stamina) || 0))
    };
    if (next.health === now.health && next.stamina === now.stamina) { return false; }
    try { mp.set(actorId, 'percentages', next); }
    catch (e) { nlog('a meal\'s restore could not be written for ' + actorId.toString(16) + ':', e); return false; }
    return true;
  }

  function consumed(actorId, baseId) {
    if (!baseId) { return ''; }
    if (isWaterItem(baseId)) { return drankWater(actorId, baseId); }
    var kind = foodKind(baseId);
    var group = foodGroup(baseId);
    if (group === 'ale' || group === 'drink' || group === 'potion') { kind = group; }
    /*
      A POTION SOMEBODY BREWED IS NOT IN ANY PLUGIN. The game makes its record
      at the alchemy lab, above 0xff000000 (see RUNTIME in recipelessCraft),
      so the food table never has it, and until 25 September it fell through
      to food: a brewed potion of healing counted as a meal. Alchemy is the
      only thing here that makes something to swallow that way; cooking works
      from recipes, and a recipe's result is a plugin's record. So it is what
      Patrick said potions are, a mouthful towards thirst.
    */
    if (!kind && baseId >= 0xff000000) { kind = 'potion'; }
    if (!kind) { kind = 'food'; }
    if (kind === 'potion' || kind === 'poison') {
      // A mouthful, not a drink. See NEEDS.potion.
      return ate(actorId, 'drink', NEEDS.potion.def);
    }
    if (group === 'tea') {
      // A drink, and the steep (#1382). See NEEDS.tea.
      ate(actorId, 'drink');
      steeped(actorId);
      return '';
    }
    if (baseId && baseId === spoiledFood()) {
      // Spoiled food (#3163): no hunger at all, and the stomach turns. The
      // sickness is the disease block's, EXPOSED.food.spoiled.
      var ateSpoiled = meal(actorId, { food: 0, sick: 'spoiled' });
      return ateSpoiled.taken && !ateSpoiled.full ? NEEDS.spoiledLine : ateSpoiled.line;
    }
    if (baseId === burntMeal()) {
      // A burnt meal (#2906): 8 hunger and the slow stamina, only for one
      // that went down, as a meal's help is.
      var ateBurnt = meal(actorId, { food: NEEDS.cookQuality.burnt.food });
      if (ateBurnt.taken && !ateBurnt.full) {
        burntDown(actorId);
        return NEEDS.cookQuality.lines.ateBurnt;
      }
      return ateBurnt.line;
    }
    if (Object.prototype.hasOwnProperty.call(NEEDS.foodGroup, group)) {
      // A meal by its group (#1382): the hunger, a soup's thirst, raw's risk.
      // Before the kind: the food table calls 29 of the 30 soups drink, so a
      // stew was 20 thirst and no hunger at all.
      var row = NEEDS.foodGroup[group];
      var ate1 = meal(actorId, row);
      // A drug refused inside the 8 seconds does nothing, the same as any meal.
      if (row.drug && ate1.taken) { dosed(actorId); }
      // A cooked meal's help (#2682), only for a meal that went down: not
      // inside the 8 seconds, and not on a full stomach, where it sits badly.
      if (ate1.taken && !ate1.full) {
        // And a properly cooked meal's restore (#8082), on the same terms.
        if (row.restore && plainDishOf(baseId)) { mealRestored(actorId, row.restore); }
        if (group === 'cooked' || group === 'soup' || group === 'feast') {
          var college = g.__thornswoodCollege;
          if (college && college.cookedMeal) { college.cookedMeal(actorId); }
        }
        var help = mealHelpOf(baseId, group);
        // A fine dish's help lasts longer (#2906), and a feast's lasts half
        // as long as a meal's, fine or plain (#3152).
        var lasts = isFine(baseId) ? NEEDS.cookQuality.fineMinutes : NEEDS.mealHelp.minutes;
        var feast = group === 'feast';
        if (feast) { lasts = lasts * NEEDS.mealHelp.feast.time; }
        return help ? mealHelped(actorId, help, lasts, feast) : '';
      }
      return ate1.line;
    }
    if (kind !== 'ale') { return ate(actorId, kind === 'drink' ? 'drink' : 'food'); }

    // Ale, and how many have gone down lately.
    var n = settle(actorId);
    var was = { food: bandOf(n.food), drink: bandOf(n.drink), rest: bandOf(n.rest),
                temp: tempBand(n.temp).name };
    var now = Date.now();
    var since = (typeof n.aleAt === 'number') ? (now - n.aleAt) : (NEEDS.ale.sober * 60000 + 1);
    var had = (since <= NEEDS.ale.sober * 60000) ? (Number(n.ale) || 0) : 0;

    var worse = 1 + (NEEDS.ale.worse * had);
    var quench = NEEDS.ale.drink * Math.max(0, 1 - (NEEDS.ale.less * had));
    if (!SURVIVAL_PAUSED) {
      n.drink = clamp(n.drink + quench);
      n.rest = clamp(n.rest + (NEEDS.ale.rest * worse));
      n.food = clamp(n.food + (NEEDS.ale.food * worse));
    }
    n.ale = had + 1;
    n.aleAt = now;
    n.drunk = drunkNow(n, now);
    n.look = lookNow(n, now);
    if (had < NEEDS.ale.helpThrough) { n.aleHelpUntil = now + NEEDS.ale.helpMinutes * 60000; }
    write(actorId, n);
    if (had < NEEDS.ale.helpThrough) { pushEffects(actorId); }

    var words = ['You drink it down. It goes well.',
                 'The second one is going down easier than it should.',
                 'Three in. You are hungry and your legs know it.',
                 'Four. You will feel this tomorrow.'];
    var said = words[Math.min(had, words.length - 1)];
    crossed(actorId, was, n);
    return said;
  }

  /*
    SOMETHING WENT DOWN, AS THE ENGINE SAW IT (#3136). mp.onEatItem in the
    injury block hands every swallow here. The engine raises it only once it
    has checked the pack holds the thing, and the same message takes it out
    (MpActor::OnEquip), so a meter moves only for an item somebody had.

    Until #3136 the meters moved on the front plugin's /ate line, which
    anybody could type: /ate and a food's id in the chat was a meal with no
    food, and a drug's window with no drug. Its comment said there was no eat
    hook, which was true before the engine raised onEatItem and stopped being
    true when it did.

    Only a person's, the way the plugin only ever spoke for its own
    character, and only an ALCH or a brewed potion, which is everything the
    plugin reported (Potion.from on what was equipped). An ingredient is
    INGR and was never a meal; what eating one teaches is the alchemy
    block's. Answers the line to say, or ''.
  */
  function eaten(actorId, baseId) {
    baseId = Number(baseId) || 0;
    if (!baseId || !onlineNow(actorId)) { return ''; }
    if (baseId < 0xff000000) {
      var type = '';
      try {
        var res = mp.lookupEspmRecordById(baseId);
        type = (res && res.record) ? String(res.record.type || '') : '';
      } catch (e) { type = ''; }
      if (type !== 'ALCH') { return ''; }
    }
    return consumed(actorId, baseId);
  }

  function wearRow(baseId) {
    if (!wearIndex) {
      wearIndex = {};
      var table = null;
      try {
        table = (typeof WARMTH !== 'undefined' && WARMTH && WARMTH.items)
          ? WARMTH.items : null;
      } catch (e) { table = null; }
      var n = 0, missed = 0;
      if (table) {
        for (var d in table) {
          if (!Object.prototype.hasOwnProperty.call(table, d)) { continue; }
          var id = 0;
          try { id = idOf(d); } catch (e) { id = 0; }
          if (id) { wearIndex[id] = table[d]; n++; } else { missed++; }
        }
      }
      // Said once, because a table that resolved nothing looks exactly like
      // everybody being naked and there would be no other way to tell.
      nlog('warmth: ' + n + ' wearables resolved, ' + missed + ' not in this load order');
    }
    return wearIndex[baseId] || null;
  }

  /*
    WHAT THE SERVER THINKS IS ON SOMEBODY, ITEM BY ITEM.

    Patrick, 23 September: "temperature was not right it said the same with
    clothes, without clothes, and with a mix". There are four things that
    produce exactly that and nothing on screen tells them apart: the meter
    being slow, the warmth table resolving nothing, the server holding no
    record of the clothes because they were handed out inside the client's
    own game, or the clothes being worth so little on a mild day that the
    difference is under a degree.

    The first is answered by the Body page in the Esc menu (it was /needs until #1631)
    saying where the warmth is heading. This answers the other three: every
    worn thing the server can see, whether the table knows it, and what it
    is worth. A piece the server has no record of
    cannot appear here at all, and that absence is the answer in the third
    case: ActionListener::OnUpdateEquipment logs 'dropped N item(s) the
    server has no record of' when the client equips something it was handed
    inside its own game, and those are invisible to everything here.
  */
  /*
    WHAT TO CALL A WORN THING.

    The table that ships inside this file is the material and the coverage
    and nothing else: the editor ids are in tools\warmth.json and are left
    out of the installed copy, which is four thousand rows. So the descriptor
    is the name, and it is the better one for this job anyway: 'ClothesFarm02
    :Skyrim.esm' says which plugin a piece came from, and which plugin it came
    from is exactly what is being asked when somebody's clothes are not
    counting.
  */
  function wornName(baseId, row) {
    if (row && row.e) { return String(row.e); }
    try {
      var d = mp.getDescFromId(baseId);
      if (d) { return String(d); }
    } catch (e) { }
    return 'id ' + Number(baseId).toString(16);
  }

  /*
    WHAT SOMEBODY IS ACTUALLY WEARING, for warmth.

    Inventory worn flags and the equipment record disagree. The client dresses
    from equipment; inventory worn is what the server asked for and can lag or
    stay set after somebody took the coat off. #608: no temp difference with
    clothes on or off. Prefer equipment when it is readable (even if empty);
    fall back to inventory worn only when equipment cannot be read.
  */
  function wornEntries(actorId) {
    try {
      var eq = mp.get(actorId, 'equipment');
      if (eq) {
        var ee = (eq.inv && eq.inv.entries) || eq.entries;
        if (ee) {
          var fromEq = [];
          for (var i = 0; i < ee.length; i++) {
            var e = ee[i];
            if (e && e.worn && e.baseId) { fromEq.push(e); }
          }
          return fromEq;
        }
      }
    } catch (e) { }
    try {
      var inv = mp.get(actorId, 'inventory');
      var entries = (inv && inv.entries) || [];
      var out = [];
      for (var j = 0; j < entries.length; j++) {
        var en = entries[j];
        if (en && en.worn && en.baseId) { out.push(en); }
      }
      return out;
    } catch (e2) { return []; }
  }

  function wornList(actorId) {
    var out = [];
    try {
      var entries = wornEntries(actorId);
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!e || !e.worn) { continue; }
        var row = wearRow(e.baseId);
        if (!row) {
          out.push({ name: wornName(e.baseId, null), worth: 0, known: false });
          continue;
        }
        // Degrees on its own (#6479). A part another piece covers better
        // counts once, by that piece, in wearing().
        var worth = 0;
        pieceParts(row).forEach(function (pp) { worth += pp.worth; });
        out.push({ name: wornName(e.baseId, row),
                   worth: Math.round(worth * NEEDS.wear.degrees), known: true });
      }
    } catch (e) { return out; }
    return out;
  }

  /*
    MASTER WEAVER'S HALF OF THE WEATHER (#1398).

    docs/systems/professions/tailor.md: clothing a master tailor makes keeps
    the weather off, and temperature.md says how much: 4 degrees of exposure
    ignored, on top of the clothing table. It does not become fur, so
    wearing() is not touched; the 4 come off what the weather, the wind,
    the night and the height are taking, and never turn them into warmth.

    A woven garment is one whose name starts with NEEDS.wear.woven.mark, which
    the craft writes on it (wovenOutput, beside mp.onCraft). One worn is enough
    and two do not ignore 8. A name typed at the enchanting table never makes
    one: the engine names what is worn as the pack names it, never as the game
    reported it (Equipment::TakeNamesFromPack, #4707), and only the server
    writes the mark. So an enchanted woven garment, which keeps its name
    through enchanting (#4608), is still woven.
  */
  function wovenWorn(actorId) {
    var mark = NEEDS.wear.woven.mark;
    var entries = wornEntries(actorId);
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (!e || !e.worn) { continue; }
      if (typeof e.name === 'string' && e.name.indexOf(mark) === 0) { return true; }
    }
    return false;
  }

  /* Out in a blizzard or a heavy storm, with no roof over you (#3176). */
  function stormy(n) {
    if (!n || n.roof || n.tent) { return false; }
    var row = weatherRow(n.sky);
    return !!(row && row.s);
  }

  // Only the weather slows the horse. The owner's other speed changes
  // stay on the person, and the needs record stays private (#8843).
  function mountStorm(actorId, n) {
    return stormy(n) && !ignoresNeeds(actorId) && !inCreation(actorId) ? NEEDS.weather.storm : 0;
  }

  function weathered(actorId, n) {
    var off = exposure(n, shelterOf(actorId));
    if (!(off < 0) || !wovenWorn(actorId)) { return off; }
    return Math.min(0, off + NEEDS.wear.woven.degrees);
  }

  /*
    WHAT IS WORN, AS DEGREES OF WARMTH (#6479): each covered part by the
    warmest piece on it, perPart x material x NEEDS.wear.degrees, added up
    and capped at NEEDS.wear.most of a whole person. A bad burn (#1383)
    halves what is worn on the burnt parts.
  */
  function wearing(actorId) {
    var covered = {};
    /*
      A BAD BURN HALVES WHAT IS WORN (#1383): injury.md, clothing on that part
      counts at half for warmth until it heals. The injury block says which
      parts and how much.
    */
    var burnt = null;
    try {
      var H = g.__thornswoodHurt;
      burnt = (H && H.burntWear) ? H.burntWear(actorId) : null;
    } catch (eBurn) { burnt = null; }
    try {
      var entries = wornEntries(actorId);
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!e || !e.worn) { continue; }
        var parts = pieceParts(wearRow(e.baseId));
        for (var p = 0; p < parts.length; p++) {
          var w = parts[p].worth;
          if (burnt && (burnt.all || burnt[parts[p].part])) { w = w * burnt.counts; }
          if (w > 0 && !(covered[parts[p].part] >= w)) { covered[parts[p].part] = w; }
        }
      }
    } catch (e) { return { worth: 0 }; }
    var total = 0;
    for (var part in covered) {
      if (Object.prototype.hasOwnProperty.call(covered, part)) { total += covered[part]; }
    }
    if (total > NEEDS.wear.most) { total = NEEDS.wear.most; }
    return { worth: total * NEEDS.wear.degrees };
  }

  /*
    The parts a warmth row covers, each with what it keeps out there: its
    material, and its weight for what it covers (NEEDS.wear.weight).
  */
  function pieceParts(row) {
    if (!row) { return []; }
    var mat = NEEDS.wear.material[row.m];
    if (typeof mat !== 'number') { mat = NEEDS.wear.material.cloth; }
    var out = [], share = 0;
    var parts = String(row.c || '').split(',');
    for (var p = 0; p < parts.length; p++) {
      var w = NEEDS.wear.perPart[parts[p]];
      if (w) { out.push({ part: parts[p], worth: w }); share += w; }
    }
    var factor = mat + heavyFor(row.w, share);
    out.forEach(function (pp) { pp.worth = pp.worth * factor; });
    return out;
  }

  /* What a piece's weight adds to its material, for the share it covers. */
  function heavyFor(weight, share) {
    var W = NEEDS.wear.weight;
    var thick = (Number(weight) || 0) / (share || 1);
    var k = (thick - W.from) / (W.full - W.from);
    if (!(k > 0)) { return 0; }
    return W.adds * (k > 1 ? 1 : k);
  }

  /*
    THE CLOTHES THE METER IS RUNNING ON, SETTLED FIRST (#6479), the same way
    as the place (#3136): the time somebody spent in a coat is banked in the
    coat. Every settle works out the time since the last one with what was
    worn then, and only afterwards takes what is worn now for the time to
    come (counted, in settle). The engine stores an equipment change before
    the gamemode hears of it, so the clothes on the record are already the
    new ones by then; this is what still knows the old ones. dressed() below
    settles at the moment of the change, so a coat counts from when it went
    on and not from the next tick. Kept in memory only: logging out drops it
    and the first settle back reads the clothes afresh.
  */
  var wornWarmth = {};   // actorId -> wearing() as of the last settle

  function wearCounted(actorId) {
    if (!Object.prototype.hasOwnProperty.call(wornWarmth, actorId)) {
      wornWarmth[actorId] = wearing(actorId);
    }
    return wornWarmth[actorId];
  }

  function counted(actorId) { wornWarmth[actorId] = wearing(actorId); }

  /*
    An equipment change the engine stored (mp.onUpdateEquipmentAttempt). Only
    a person online has a meter running; the engine raises it only for the
    sender's own character, and this holds that rather than trusting it.
  */
  function dressed(actorId) {
    if (!onlineNow(actorId)) { return; }
    wearCounted(actorId);
    settle(actorId);
  }

  /** How much faster working drains rest, by the best rank this person holds. */
  function workMultiplier(actorId, savedOnly) {
    var best = 'novice';
    try {
      var P = g.__thornswoodProgression;
      var C = g.__thornswoodCharacter;
      if (P && C && C.stateOf) {
        var s = projectionCharacter(actorId, savedOnly);
        var ranks = (s && s.ranks) || {};
        var order = ['novice', 'advanced', 'expert', 'master'];
        for (var k in ranks) {
          if (!Object.prototype.hasOwnProperty.call(ranks, k)) { continue; }
          if (order.indexOf(ranks[k]) > order.indexOf(best)) { best = ranks[k]; }
        }
      }
    } catch (e) { if (savedOnly) { throw e; } }
    return NEEDS.workRest[best] || NEEDS.workRest.novice;
  }

  /** What this person is recovering per hour, by where they are resting. */
  function restingGain(actorId, n, savedOnly) {
    if (!n.resting) { return 0; }
    var base = NEEDS.recover[n.resting] || 0;
    if (!base) { return 0; }
    if (bardNear(actorId, savedOnly)) { base += NEEDS.bard; }
    return base;
  }

  /*
    A bard playing where this person is resting.

    Grim's idea and Patrick's yes. Somebody counts as a bard for this when the
    server has seen them playing, they are together (social's together(), #5046), and it saw them
    in the last few minutes. There is no bard profession in the rulebook to
    read, and inventing one here would be settling a design question that is
    Patrick's.

    PLAYING, NOT SAYING (#1631). This used to be the word /bard, and nothing
    people do is a typed word any more. Patrick's answer on #1631, 4 Oct:
    "instrument emotes require the instrument, so if they do an emote with an
    instrument have that count as /bard, and also add a singing emote for
    people that are only singing". So a bard is somebody whose last animation
    is the emote wheel's Lute, Flute or Drum with that instrument in the pack,
    or its Sing, which needs nothing. The server reads both itself: the
    animation is the engine's lastAnimEvent, the last one the client sent for
    its own character, which the engine clears the moment they move; the
    instrument is the server's own inventory. No line from the client is
    asked or believed. Each tick that sees them playing is the word said
    again, so a bard counts while they play and for BARD_FOR after.
  */
  var BARDS = {};
  var BARD_FOR = 300000;
  /* The wheel's bard emotes by their event, lowercased the way the engine's
     is compared, and the instrument each needs in the pack. Sing needs none.
     The instruments are the Woodwright's, the same three local ids the
     wheel asks for (thornswood-emotes.js, INSTRUMENTS). */
  var BARD_PLAYS = {
    idlelutestart: 'dabab:Skyrim.esm',
    idleflutestart: 'daba7:Skyrim.esm',
    idledrumstart: 'daba9:Skyrim.esm',
    idleblowhornstormcloak: ['200b6:Skyrim.esm', '200ba:Skyrim.esm'],
    idledialoguehappystart: ''
  };

  /* Does this pack hold one of this record. */
  function carries(actorId, desc) {
    var id = idOf(desc);
    if (!id) { return false; }
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return false; }
    var entries = (inv && inv.entries) || [];
    for (var i = 0; i < entries.length; i++) {
      if (entries[i] && entries[i].baseId === id && entries[i].count > 0) { return true; }
    }
    return false;
  }

  /* Is the server seeing this person play: a bard emote is the last thing
     their client played, they have not moved since, and the instrument it
     needs is in their pack. */
  function playing(actorId) {
    var ev = '';
    try { ev = String(mp.get(actorId, 'lastAnimEvent') || '').toLowerCase(); } catch (e) { return false; }
    if (!ev || !Object.prototype.hasOwnProperty.call(BARD_PLAYS, ev)) { return false; }
    var needed = BARD_PLAYS[ev];
    return !needed || (Array.isArray(needed) ? needed.some(function (desc) { return carries(actorId, desc); }) : carries(actorId, needed));
  }

  /* Everybody online the server sees playing is a bard from now. Asked by
     the tick, before anybody's meters are settled, so a bard counts for the
     people resting beside them in the same pass. */
  function bardSeen(online) {
    for (var i = 0; i < online.length; i++) {
      if (playing(online[i])) { bard(online[i]); }
    }
  }

  /* Within earshot means together, as the party bonus counts it (#5046):
     the same interior, or outdoors within the Near you reach. The same cell
     description alone was the whole worldspace outdoors. */
  function bardNear(actorId, savedOnly) {
    var soc = g.__thornswoodSocial;
    if (!soc || !soc.together) { return false; }
    var now = Date.now();
    for (var id in BARDS) {
      if (!Object.prototype.hasOwnProperty.call(BARDS, id)) { continue; }
      if (now - BARDS[id] > BARD_FOR) { if (!savedOnly) { delete BARDS[id]; } continue; }
      var who = Number(id);
      if (who === actorId) { continue; }
      if (soc.together(actorId, who)) { return true; }
    }
    return false;
  }

  /*
    The actor value changes the three meters add up to, for the client.

    Folded into the same map the skill tree already sends, so nothing new is
    needed on the client at all: thornswood-front.js reads panel.effects and
    sets every name in it. A penalty is a negative number in the same map.
  */
  function effects(actorId, n) {
    var out = {};
    if (ignoresNeeds(actorId)) {
      var tools = g.__thornswoodStaffTools;
      var speed = tools && tools.speedBonus ? tools.speedBonus(actorId) : 0;
      return speed ? { speedMult: speed } : out;
    }
    if (!n) { return out; }
    function add(cost) {
      for (var av in cost) {
        if (!Object.prototype.hasOwnProperty.call(cost, av)) { continue; }
        out[av] = (Object.prototype.hasOwnProperty.call(out, av) ? out[av] : 0) + cost[av];
      }
    }
    /*
      A DISEASE READS AS THE METER IT IS CLOSEST TO (#1383). disease.md: ill is
      the weary penalties of that meter and bad is the bad ones, so the meter
      counts as at least that band while it lasts. The injury block answers which, and what a broken or
      crooked limb and an agreed loss add on top.
    */
    var hurt = { floors: {}, add: {} };
    try {
      var H = g.__thornswoodHurt;
      if (H && H.forNeeds) { hurt = H.forNeeds(actorId) || hurt; }
    } catch (eHurt) { }
    var floors = hurt.floors || {};
    var order = ['fine', 'weary', 'bad', 'spent'];
    function atLeast(band, floor) {
      return (floor && order.indexOf(floor) > order.indexOf(band)) ? floor : band;
    }
    var meters = SURVIVAL_PAUSED ? [] : ['food', 'drink', 'rest'];
    for (var i = 0; i < meters.length; i++) {
      var floor = floors[meters[i]];
      add(COST[meters[i]][atLeast(bandOf(n[meters[i]]), floor)] || {});
    }
    // And temperature, which is read as a distance from comfort in either
    // direction rather than as a level. See TEMP_COST. A chill is the cold
    // side's: on top of the heat when somebody chilled stands at a forge.
    var t = tempBand(typeof n.temp === 'number' ? n.temp : NEEDS.comfort);
    if (t.cold || t.name === 'fine') {
      add(TEMP_COST.cold[atLeast(t.name, floors.cold)] || {});
    } else {
      add(TEMP_COST.hot[t.name] || {});
      if (floors.cold) { add(TEMP_COST.cold[floors.cold] || {}); }
    }
    // A blizzard or a heavy storm: 15 per cent slower while out in it (#3176).
    if (stormy(n)) { add({ speedMult: -NEEDS.weather.storm }); }
    add(hurt.add || {});
    // The first two ales: +0.05 melee damage for 5 minutes (#1382).
    if (n.aleHelpUntil && Date.now() < n.aleHelpUntil) { add({ attackDamageMult: NEEDS.ale.help }); }
    // A cooked meal's stamina help: +10% stamina recovery while it lasts (#2682).
    if (n.mealHelp === 'stamina' && Date.now() < (Number(n.mealHelpUntil) || 0)) {
      add({ staminaRateMult: NEEDS.mealHelp.stamina * helpStrength(n) });
    }
    // A burnt meal: -10% stamina recovery while it lasts (#2906).
    if (Date.now() < (Number(n.burntUntil) || 0)) {
      add({ staminaRateMult: NEEDS.cookQuality.burnt.stamina });
    }
    // A hangover: -25% stamina recovery for its 10 minutes (#3153).
    if (Date.now() < (Number(n.hangoverUntil) || 0)) { add(NEEDS.ale.hangover); }
    // Withdrawal: -10% stamina and magicka recovery for its 30 minutes (#3153).
    if (Date.now() < (Number(n.withdrawalUntil) || 0)) { add(NEEDS.drug.withdrawal.cost); }
    return out;
  }

  /** What the panel draws. */
  function view(actorId) {
    var n = settle(actorId);
    var t = tempBand(n.temp),now=Date.now();
    var durations=[['Ale damage bonus',n.aleHelpUntil],['Cooked meal '+(n.mealHelp||''),n.mealHelpUntil],['Burnt meal',n.burntUntil],['Hangover',n.hangoverUntil],['Withdrawal',n.withdrawalUntil],['Drug effect',n.drugUntil],['Tea warmth',n.teaUntil]].filter(function(row){return Number(row[1])>now;}).map(function(row){return {name:row[0],remainingMs:row[1]-now};});
    return {
      timedEffects:durations,
      survivalPaused: SURVIVAL_PAUSED,
      food: Math.round(n.food), drink: Math.round(n.drink), rest: Math.round(n.rest),
      temp: Math.round(n.temp),
      currentEffects: effects(actorId, n),
      foodBand: bandOf(n.food), drinkBand: bandOf(n.drink), restBand: bandOf(n.rest),
      // Temperature says which way as well as how badly, because "cold" and
      // "hot" are different words on a bar and 34 means nothing on its own.
      tempBand: t.name, tempCold: !!t.cold,
      resting: n.resting || '', place: n.place || '',
      // What logging out where they are now would do (#2246), from the same
      // NEEDS.away row the arrival reads, so the Body page cannot drift.
      away: awayWords(n.resting),
      /*
        WHY THE NUMBER IS WHAT IT IS, added 23 September.

        Patrick, in the world: "temp in general isn't working not just with
        fire", after seeing 51 indoors and 53 to 54 outdoors and reading it
        as backwards. The meter moves toward its target by half the distance
        every three minutes, so almost every number anybody ever sees is
        mid-journey, and a number mid-journey with no target beside it is
        indistinguishable from a broken one. 51 indoors was on its way up to
        58 and 53 outdoors was on its way down to 44, which is the system
        working and looks exactly like the system failing.

        So the target travels with the reading, along with the four things
        that set it. Then the next report is a measurement rather than an
        impression, and a real fault is told apart from a slow one in one
        command.
      */
      tempTarget: Math.round(warmthTarget(actorId, n)),
      roof: !!n.roof, night: !!n.night,
      fireAway: (typeof n.fire === 'number' && n.fire >= 0) ? Math.round(n.fire) : -1,
      fireWorth: Math.round(nearbyFireWarmth(n, actorId)),
      burning: burningUntil(actorId) > Date.now(),
      exposure: Math.round(weathered(actorId, n)),
      // How much slower a storm makes you right now, 0 when not in one (#3176).
      storm: stormy(n) ? NEEDS.weather.storm : 0,
      // What is worn, in degrees, and what everyday clothes are (#6479).
      clothes: Math.round(wornWorth(actorId, n)),
      everyday: Math.round(everyday()),
      // How wet, moving and a drink's heat, in degrees on the target (#6479).
      wet: Math.round(wetness(n) * 100),
      moving: Math.round(activityWorth(actorId, n)),
      movingBand: activityBand(actorId, n),
      drinkWarm: Math.round(drinkWarmth(n)),
      sheltered: !n.roof && !n.tent && shelterOf(actorId) < 1,
      tent: !!n.tent,
      worn: wornList(actorId)
    };
  }

  /*
    YOU, BODY IN THE ESC MENU: each need with its word, what it costs right now
    and what fills it, and what else is on them. The costs and the fills are
    read off the tables the meters use, so the page cannot say another number.
  */
  var BAND_WORDS = {
    food: { fine: 'Fed', weary: 'Hungry', bad: 'Starving', spent: 'Famished' },
    drink: { fine: 'Quenched', weary: 'Thirsty', bad: 'Parched', spent: 'Dry' },
    rest: { fine: 'Rested', weary: 'Tired', bad: 'Exhausted', spent: 'Spent' }
  };
  var COLD_WORDS = { fine: 'Comfortable', weary: 'Chilly', bad: 'Cold', spent: 'Freezing' };
  var HOT_WORDS = { fine: 'Comfortable', weary: 'Warm', bad: 'Hot', spent: 'Burning' };
  function fills() {
    var F = NEEDS.foodGroup, W = NEEDS.waterSource, R = NEEDS.recover, M = NEEDS.mealHelp, D = NEEDS.drinkWarm, H = g.__thornswoodHurt;
    var sick = (H && H.EXPOSED) || {};
    function chance(kind, why, words) { return why && sick[kind] && sick[kind][why] ? ', ' + Math.round(sick[kind][why] * 100) + '% ' + words : ''; }
    function water(row) { return '+' + row.thirst + chance('fouled', row.fouled, 'fouled'); }
    function hour(n) { return '+' + n + ' an hour'; }
    return {
      food: [['Cooked meal', '+' + F.cooked.food], ['Soup', '+' + F.soup.food + ', thirst +' + F.soup.drink], ['Feast', '+' + F.feast.food],
        ['Bread, cheese, ingredients', '+' + F.prepared.food], ['Raw', '+' + F.raw.food + chance('food', F.raw.sick, 'food sickness')]],
      drink: [['A well, melted ice, boiled water', water(W.well)], ['A river', water(W.river)], ['Standing water', water(W.standing)], ['The sea', water(W.sea)],
        ['Ale', '+' + NEEDS.ale.drink + ', rest ' + NEEDS.ale.rest], ['A potion', '+' + NEEDS.potion.def]],
      rest: [['Your own bed', hour(R.bed)], ['A bed you are allowed in', hour(R.inn)], ['An inn or temple bed', hour(R.common)],
        ['A seat by a fire', hour(R.campfire)], ['A bard playing nearby', hour(NEEDS.bard)]],
      temp: [['A fire at your feet', '+' + NEEDS.fire.at], ['A hot meal', '+' + M.warm + ' for ' + M.minutes + ' min'], ['Tea', '+' + D.tea + ' for ' + D.teaMinutes + ' min'],
        ['Ale', '+' + D.ale + ' for ' + D.aleMinutes + ' min'], ['Running or working', '+' + NEEDS.activity.run]]
    };
  }
  function page(actorId) {
    var n = settle(actorId), now = Date.now(), t = tempBand(n.temp), full = fills(), on = [], needs = {};
    ['food', 'drink', 'rest'].forEach(function (k) {
      var band = bandOf(n[k]);
      needs[k] = { value: n[k], word: BAND_WORDS[k][band], band: band, costs: SURVIVAL_PAUSED ? {} : COST[k][band], fills: full[k] };
    });
    needs.temp = { value: n.temp, word: (t.cold ? COLD_WORDS : HOT_WORDS)[t.name], band: t.name, costs: TEMP_COST[t.cold ? 'cold' : 'hot'][t.name], fills: full.temp };
    function lasts(name, until, gives, does) { if (Number(until) > now) { on.push({ name: name, until: Number(until), gives: gives, does: does || '' }); } }
    lasts('Ale', n.aleHelpUntil, { attackDamageMult: NEEDS.ale.help });
    lasts(n.mealHelp === 'warm' ? 'Warm meal' : 'Good meal', n.mealHelp === 'guard' ? 0 : n.mealHelpUntil,
      n.mealHelp === 'stamina' ? { staminaRateMult: NEEDS.mealHelp.stamina * helpStrength(n) } : {},
      n.mealHelp === 'warm' ? 'Warmer by ' + NEEDS.mealHelp.warm * helpStrength(n) : '');
    lasts('Burnt meal', n.burntUntil, { staminaRateMult: NEEDS.cookQuality.burnt.stamina });
    lasts('Hangover', n.hangoverUntil, NEEDS.ale.hangover);
    lasts('Withdrawal', n.withdrawalUntil, NEEDS.drug.withdrawal.cost);
    lasts('Stimulant', n.drugUntil, {}, 'Rest does not drain');
    lasts('Tea', n.teaUntil, {}, 'Rest drains at half');
    var wet = wetness(n);
    if (wet) { on.push({ name: 'Wet', does: 'Clothes keep less heat', until: wetNow(n) ? 0 : n.wetFrom + NEEDS.wetMinutes * 60000 }); }
    if (stormy(n)) { on.push({ name: 'Storm', gives: { speedMult: -NEEDS.weather.storm } }); }
    return { survivalPaused: SURVIVAL_PAUSED, needs: needs, on: on };
  }

  /*
    THE FOUR BARS AS ONE LINE OF TEXT (#2267), the answer to /needs and
    /need.

    Patrick, 24 September, when the launcher's Settings got "Show the needs
    bars on screen": hide them "so it doesnt show and they can do /needs to
    find it all". #1631 took /needs out on 4 Oct under "buttons, not
    commands", and on 11 Oct Patrick put it back as an exception to that
    rule: for somebody who hid the bars and wants a quick text version of
    them. It is another view of what the bars and the Body page in the Esc menu already
    show, so it says the same things the bars say, with the same words: the
    three meters as a per cent with their band, Temp as its word and number,
    where the warmth is heading, and where they are resting. The working out
    of the warmth and what is counted as worn stay on the Body page, which
    this names. Nothing here moves a meter: view() settles, the way the K
    panel's read does.
  */
  var REST_SAID = {
    sit: 'sitting', campfire: 'sitting by a fire', rough: 'in a bed nobody can lend you',
    camp: 'in a bed by a fire', inn: 'in a bed you may use', bed: 'in your own bed',
    // An inn or a temple nobody holds (#2246).
    common: 'in an inn or temple bed nobody holds', commonfire: 'in an inn or temple bed by a fire',
    // A bedroll, under the bed of the same place (#8129).
    rollrough: 'on a bedroll, sleeping rough', rollcamp: 'on a bedroll by a fire',
    rollinn: 'on a bedroll you may use', rollbed: 'on your own bedroll',
    rollcommon: 'on an inn or temple bedroll nobody holds', rollcommonfire: 'on an inn or temple bedroll by a fire'
  };

  /* The HUD's word for a temperature, the same steps as tempWord in hudScript. */
  function tempWord(v) {
    if (v < 15) { return 'Freezing'; }
    if (v < 30) { return 'Cold'; }
    if (v < 42) { return 'Chilly'; }
    if (v <= 58) { return 'Fine'; }
    if (v <= 70) { return 'Warm'; }
    if (v <= 85) { return 'Hot'; }
    return 'Burning';
  }

  function textView(actorId) {
    if (inCreation(actorId)) {
      return 'Your needs start once you leave the hall and arrive in your town.';
    }
    var v = view(actorId);
    var heading = (v.tempTarget > v.temp) ? ', warming toward ' + v.tempTarget
                : (v.tempTarget < v.temp) ? ', cooling toward ' + v.tempTarget : '';
    if (v.survivalPaused) {
      return 'Hunger, thirst and rest are paused. Temp ' + tempWord(v.temp) + ' ' + v.temp + heading + '.';
    }
    var rest = v.resting ? ' You are resting, ' + (REST_SAID[v.resting] || v.resting) + '.' : '';
    return 'Hunger ' + v.food + '% (' + v.foodBand + '), Thirst ' + v.drink + '% (' + v.drinkBand +
           '), Rest ' + v.rest + '% (' + v.restBand + '), Temp ' + tempWord(v.temp) + ' ' + v.temp +
           heading + '.' + rest + ' Needs in the Esc menu says what sets each one.';
  }

  /*
    ---------------------------------------------- the fire, measured here

    THE SERVER MEASURES THE FIRE ITSELF (#4722, #4940). The client used to say
    how far the nearest fire was at the end of its /place line, and that it
    was alight with /burn 1, and the server took both as given. Anybody could
    type either: a typed fire distance of 0 was a fire's warmth anywhere, a
    boil of the river water they carried, a dye steeped and a seat that rested
    like a campfire's, and a typed /burn 1 set everybody standing near them
    alight with nothing burning them. The server had no way to check, because
    the flames are movable statics and the engine loads no static into its
    world.

    FIRE_SPOTS is every placed lit fire of the load order (Build-FireTable.js
    reads them out of the plugins with the same rows the client looks for),
    under the cell or worldspace worldOrCellDesc names. So the distance is
    worked out here from where the server has the person, the same way the
    client works it out from where it draws them: the nearest spot within
    reach, flame or working heat; and the coals, a flame's own distance over
    its scale at INSIDE or less, the same catch the client burns somebody by.
    The fire field of /place is not read.

    A cell's spots are put in squares of FIRE_SQUARE units the first time it
    is asked about, so a measure in Tamriel looks at the spots of the nine
    squares around the person and not at every fire in Skyrim.
  */
  var FIRE_SQUARE = 1024;
  var fireSquares = {};   // place -> { 'x|y': [spots] }
  var fireSquaresOfItems = null;   // the FIRE_SPOTS.items those squares were made from
  var coalsAt = {};       // actorId -> when the server last measured them in the coals

  function fireSquaresOf(where) {
    var items = (typeof FIRE_SPOTS !== 'undefined' && FIRE_SPOTS && FIRE_SPOTS.items) || null;
    if (items !== fireSquaresOfItems) { fireSquares = {}; fireSquaresOfItems = items; }
    if (Object.prototype.hasOwnProperty.call(fireSquares, where)) { return fireSquares[where]; }
    var out = {};
    var list = (items && Object.prototype.hasOwnProperty.call(items, where)) ? items[where] : [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      var k = Math.floor(s[0] / FIRE_SQUARE) + '|' + Math.floor(s[1] / FIRE_SQUARE);
      (out[k] = out[k] || []).push(s);
    }
    fireSquares[where] = out;
    return out;
  }

  /*
    How far the nearest lit fire is from where the server has this person,
    or -1 with none in reach; and whether they stand in a flame's coals.
  */
  /*
    Where the server has somebody: the cell or worldspace and the position,
    read once and handed to each measure that needs them (the room, the
    height and the fire, #7805), so a tick reads them once a person.
  */
  function whereNow(actorId) {
    try {
      var at = mp.get(actorId, 'locationalData');
      if (at && Array.isArray(at.pos)) return { cell: String(at.cellOrWorldDesc || ''), pos: at.pos };
      return { cell: String(mp.get(actorId, 'worldOrCellDesc') || ''), pos: mp.get(actorId, 'pos') };
    } catch (e) { return { cell: '', pos: null }; }
  }

  function fireHere(actorId, at) {
    var none = { away: -1, coals: false };
    at = at || whereNow(actorId);
    var where = at.cell, pos = at.pos;
    if (!where || !Array.isArray(pos) || !isFinite(pos[0]) || !isFinite(pos[1]) || !isFinite(pos[2])) { return none; }
    var reach = NEEDS.fire.reach || 1;
    var inside = (typeof FIRE_SPOTS !== 'undefined' && FIRE_SPOTS && FIRE_SPOTS.inside) || 0;
    var squares = fireSquaresOf(where);
    var gx = Math.floor(pos[0] / FIRE_SQUARE), gy = Math.floor(pos[1] / FIRE_SQUARE);
    var best = -1, coals = false;
    for (var x = gx - 1; x <= gx + 1; x++) {
      for (var y = gy - 1; y <= gy + 1; y++) {
        var here = squares[x + '|' + y];
        if (!here) { continue; }
        for (var i = 0; i < here.length; i++) {
          var s = here[i];
          var dx = s[0] - pos[0], dy = s[1] - pos[1], dz = s[2] - pos[2];
          var d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d > reach) { continue; }
          if (best < 0 || d < best) { best = d; }
          // A working heat warms and never catches (#2259).
          if (s[4] === 0 && d / (s[3] || 1) <= inside) { coals = true; }
        }
      }
    }
    if (coals) { coalsAt[actorId] = Date.now(); }
    return { away: best, coals: coals };
  }

  /*
    The fires the HUD measures from each frame (heading): every spot within
    reach of the FIRE_SQUARE somebody stands in, as [x, y, z], and the
    square they were taken for, so fireTick writes a new list the moment
    somebody walks into another square or another cell. Wherever in the
    square they walk, nothing outside the list is in reach. 16 at most in
    this load order (Solitude's docks and Raven Rock).
  */
  var fireSquareOf = {};   // actorId -> the square its last list was taken for

  /*
    WHETHER SOMEBODY STANDS INSIDE A TENT (NEEDS.tent, #6479).

    TENT_SPOTS is every placed tent of the load order (Build-TentTable.js),
    by the cell or worldspace it stands in: its position, its turn, its
    scale and the box its model fills. Each tent is put, once, in every
    square of FIRE_SQUARE its box can reach, with the turn made into the
    three rows that take a world offset into the model (the same turn as
    modelPointAt in Build-FireTable.js, whose rows those are). A tent holds
    somebody when where they stand, taken into the model and divided by the
    scale, is inside the box, with NEEDS.tent.feet of slope below its floor.
  */
  var tentSquares = {};            // place -> { 'x|y': [tents] }
  var tentSquaresOfItems = null;   // the TENT_SPOTS.items those squares were made from

  function tentFrom(s) {
    var sx = Math.sin(s[3]), cx = Math.cos(s[3]);
    var sy = Math.sin(s[4]), cy = Math.cos(s[4]);
    var sz = Math.sin(s[5]), cz = Math.cos(s[5]);
    var k = s[6] > 0 ? s[6] : 1;
    return {
      at: [s[0], s[1], s[2]], scale: k,
      u: [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz],
      v: [cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz],
      w: [-sy, sx * cy, cx * cy],
      box: [s[7], s[8], s[9], s[10], s[11], s[12]]
    };
  }

  function tentSquaresOf(where) {
    var items = (typeof TENT_SPOTS !== 'undefined' && TENT_SPOTS && TENT_SPOTS.items) || null;
    if (items !== tentSquaresOfItems) { tentSquares = {}; tentSquaresOfItems = items; }
    if (Object.prototype.hasOwnProperty.call(tentSquares, where)) { return tentSquares[where]; }
    var out = {};
    var list = (items && Object.prototype.hasOwnProperty.call(items, where)) ? items[where] : [];
    for (var i = 0; i < list.length; i++) {
      var t = tentFrom(list[i]);
      var b = t.box, r = 0;
      for (var c = 0; c < 4; c++) {
        var cxr = c & 1 ? b[3] : b[0], cyr = c & 2 ? b[4] : b[1];
        r = Math.max(r, Math.sqrt(cxr * cxr + cyr * cyr));
      }
      r = r * t.scale + NEEDS.tent.feet;
      var x0 = Math.floor((t.at[0] - r) / FIRE_SQUARE), x1 = Math.floor((t.at[0] + r) / FIRE_SQUARE);
      var y0 = Math.floor((t.at[1] - r) / FIRE_SQUARE), y1 = Math.floor((t.at[1] + r) / FIRE_SQUARE);
      for (var gx = x0; gx <= x1; gx++) {
        for (var gy = y0; gy <= y1; gy++) { (out[gx + '|' + gy] = out[gx + '|' + gy] || []).push(t); }
      }
    }
    tentSquares[where] = out;
    return out;
  }

  function insideTent(t, pos) {
    var d = [pos[0] - t.at[0], pos[1] - t.at[1], pos[2] - t.at[2]];
    var lx = (d[0] * t.u[0] + d[1] * t.u[1] + d[2] * t.u[2]) / t.scale;
    var ly = (d[0] * t.v[0] + d[1] * t.v[1] + d[2] * t.v[2]) / t.scale;
    var lz = (d[0] * t.w[0] + d[1] * t.w[1] + d[2] * t.w[2]) / t.scale;
    var b = t.box;
    return lx >= b[0] && lx <= b[3] && ly >= b[1] && ly <= b[4] &&
           lz >= b[2] - NEEDS.tent.feet / t.scale && lz <= b[5];
  }

  function tentHere(actorId, at) {
    at = at || whereNow(actorId);
    var where = at.cell, pos = at.pos;
    if (!where || !Array.isArray(pos) || !isFinite(pos[0]) || !isFinite(pos[1]) || !isFinite(pos[2])) { return false; }
    var list = tentSquaresOf(where)[Math.floor(pos[0] / FIRE_SQUARE) + '|' + Math.floor(pos[1] / FIRE_SQUARE)] || [];
    for (var i = 0; i < list.length; i++) {
      if (insideTent(list[i], pos)) { return true; }
    }
    return false;
  }

  function fireSquareKey(actorId, at) {
    at = at || whereNow(actorId);
    var where = at.cell, pos = at.pos;
    if (!where || !Array.isArray(pos) || !isFinite(pos[0]) || !isFinite(pos[1])) { return ''; }
    return where + '|' + Math.floor(pos[0] / FIRE_SQUARE) + '|' + Math.floor(pos[1] / FIRE_SQUARE);
  }

  function firesAround(actorId) {
    var key = fireSquareKey(actorId);
    fireSquareOf[actorId] = key;
    if (!key) { return []; }
    var bits = key.split('|');
    var gx = Number(bits[bits.length - 2]), gy = Number(bits[bits.length - 1]);
    var where = bits.slice(0, bits.length - 2).join('|');
    var reach = NEEDS.fire.reach || 1;
    var x0 = gx * FIRE_SQUARE - reach, x1 = (gx + 1) * FIRE_SQUARE + reach;
    var y0 = gy * FIRE_SQUARE - reach, y1 = (gy + 1) * FIRE_SQUARE + reach;
    var squares = fireSquaresOf(where), out = [];
    for (var x = gx - 1; x <= gx + 1; x++) {
      for (var y = gy - 1; y <= gy + 1; y++) {
        var here = squares[x + '|' + y];
        if (!here) { continue; }
        for (var i = 0; i < here.length; i++) {
          var s = here[i];
          if (s[0] < x0 || s[0] >= x1 || s[1] < y0 || s[1] >= y1) { continue; }
          out.push([Math.round(s[0]), Math.round(s[1]), Math.round(s[2])]);
        }
      }
    }
    return out;
  }

  /*
    THE FIRE MOVES WITH THE PERSON, SETTLED FIRST like a place (#3136): the
    time spent at the old distance is banked before the new one is written.
    Asked on every /place line, which the client sends as anything about
    where somebody stands changes, and on every tick, so walking away from a
    fire takes its warmth away whatever the client says. Answers the record,
    written when the distance changed.
  */
  function measureFire(actorId, n, at) {
    var away = fireHere(actorId, at).away;
    if (n.fire === away) { return false; }
    n.fire = away;
    write(actorId, n);
    return true;
  }

  /*
    INDOORS IS THE CELL THE SERVER HAS THEM IN (#7805).

    The client's "indoors" and its roof bit are both cell.isInterior() on its
    own machine, a fact the server already holds: an interior cell is any
    cell that is not one of the load order's worldspaces (WORLDSPACES, the
    same test the respawn, the party and the spoilage blocks use). Until
    #7805 place() took the client's word for both, so a typed /place indoors
    in a blizzard set the warmth target to a room's 58 instead of the
    storm's 16, took the wind and the falling snow off (exposure reads the
    roof), and stopped the season block rolling a sky for them at all.

    The height is the same kind of fact: the client sent its own feet,
    rounded to five hundred, and the server has the same position. It
    decides the mountains' climate and the cold of the heights.

    So a room, a roof and a height are measured here, on every /place line
    and on every needs tick, and the client's fields for them are not read.
  */
  function indoorsHere(at) {
    return !!at.cell && !WORLDSPACES.has(at.cell);
  }

  function heightHere(at) {
    var z = Array.isArray(at.pos) ? Number(at.pos[2]) : NaN;
    return isFinite(z) ? Math.round(z / 500) * 500 : 0;
  }

  /*
    THE NIGHT, THE SNOW UNDERFOOT AND THE WATER ARE THE SERVER'S TOO (#8318).

    After #7805 three parts of a /place line were still the client's word,
    and anybody can type the line: "/place outdoors" standing in the snow got
    the open air's 40 instead of the snow's 16, in the sea it got 40 instead
    of the water's 8, and a night bit of 0 took the night's cold off. Each is
    a fact the server holds:

    - the night is the hour of the sky, which the engine paints from the
      realm clock (NEEDS.weather.nightFrom says how), and the server holds
      that clock (gameNowMs);
    - the snow underfoot is the land's texture where somebody stands, which
      is in the LAND records of the load order, the same material the
      client asks the game for (GROUND.snow, Build-GroundTable.js);
    - the water is the depth of the water over their feet, from their cell's
      water plane or a placed water's (GROUND.water and GROUND.placed), the
      same two the client measures wading by.

    So the place is measured here, on every /place line and on every needs
    tick, in the client's own order of what wins: the water, then a room,
    then the snow, then the rain, then the open air (placeKind in the front
    plugin). The client's word is read for the rain alone, out of doors on
    bare ground: the rain is the weather it reports, and the season block's
    roll (skyAdjust) puts it on or takes it off whatever the line said.
  */
  var DAY_MS = 24 * 60 * 60 * 1000;
  var HOUR_MS = 60 * 60 * 1000;
  /* The game's time now, on the realm clock the sky is painted from. An
     engine without getRealmClock paints the sky from UTC. */
  function gameNowMs() {
    if (typeof mp !== 'undefined' && mp && typeof mp.getRealmClock === 'function') {
      return Number(mp.getRealmClock().gameMs);
    }
    return Date.now();
  }
  function nightNow(now) {
    var ms = ((Number(now) % DAY_MS) + DAY_MS) % DAY_MS;
    var hour = ms / HOUR_MS;
    return hour < NEEDS.weather.nightUntil || hour >= NEEDS.weather.nightFrom;
  }

  function groundTable() {
    return (typeof GROUND !== 'undefined' && GROUND) ? GROUND : null;
  }

  // The points of a LAND quadrant, a cell and a quadrant's grid
  // (Build-GroundTable.js lays the bits out the same way).
  var LAND_CELL = 4096;
  var LAND_SIDE = 17;
  var LAND_STEP = 128;
  var snowBits = {};          // "<world>|<x>|<y>" -> the cell's points, as bytes
  var snowBitsOf = null;      // the GROUND those were decoded from

  /*
    Whether the land where the server has somebody is snow: their exterior
    cell's point nearest them, the same point of the same LAND the game reads
    the material of. A room has no land.
  */
  function snowHere(at) {
    var G = groundTable();
    if (!G || !G.snow || !at.cell || !WORLDSPACES.has(at.cell)) { return false; }
    var pos = at.pos;
    if (!Array.isArray(pos) || !isFinite(pos[0]) || !isFinite(pos[1])) { return false; }
    var world = G.snow[at.cell];
    if (!world) { return false; }
    var gx = Math.floor(pos[0] / LAND_CELL), gy = Math.floor(pos[1] / LAND_CELL);
    var key = gx + '|' + gy;
    var code = Object.prototype.hasOwnProperty.call(world, key) ? world[key] : 0;
    if (!code) { return false; }
    if (code === 1) { return true; }
    if (snowBitsOf !== G) { snowBits = {}; snowBitsOf = G; }
    var whole = at.cell + '|' + key;
    var bytes = snowBits[whole];
    if (!bytes) { bytes = snowBits[whole] = Buffer.from(String(code), 'base64'); }
    var lx = pos[0] - gx * LAND_CELL, ly = pos[1] - gy * LAND_CELL;
    var half = LAND_CELL / 2;
    var qx = lx >= half ? 1 : 0, qy = ly >= half ? 1 : 0;
    var vx = Math.max(0, Math.min(LAND_SIDE - 1, Math.round((lx - qx * half) / LAND_STEP)));
    var vy = Math.max(0, Math.min(LAND_SIDE - 1, Math.round((ly - qy * half) / LAND_STEP)));
    var bit = (qy * 2 + qx) * LAND_SIDE * LAND_SIDE + vy * LAND_SIDE + vx;
    return !!((bytes[bit >> 3] >> (bit & 7)) & 1);
  }

  /*
    The height of the water plane of the cell the server has somebody in, or
    null with none: a room's own (only a room whose record has water), or an
    exterior cell's, which is its worldspace's default unless the cell gives
    its own or has no water at all.
  */
  function planeHere(at, inside) {
    var G = groundTable();
    if (!G || !G.water || !at.cell) { return null; }
    var W = G.water;
    if (inside) {
      return (W.rooms && Object.prototype.hasOwnProperty.call(W.rooms, at.cell)) ? W.rooms[at.cell] : null;
    }
    var pos = at.pos;
    if (!Array.isArray(pos) || !isFinite(pos[0]) || !isFinite(pos[1])) { return null; }
    var key = Math.floor(pos[0] / LAND_CELL) + '|' + Math.floor(pos[1] / LAND_CELL);
    var own = W.cells && W.cells[at.cell];
    if (own && Object.prototype.hasOwnProperty.call(own, key)) { return own[key]; }
    var h = W.worlds ? W.worlds[at.cell] : null;
    return typeof h === 'number' ? h : null;
  }

  /*
    THE PLACED WATERS (#2302), the pools and troughs a cell's plane does not
    know: each placed by a reference, turned and scaled with it, with its
    activator's footprint. Put in squares like the tents, once a place, each
    in every square its footprint can reach. Somebody is in one when the
    vertical line through them meets its surface inside the footprint, the
    same sum as the front plugin's placedWaterAt: the surface is found
    first and only then taken into the water's own frame.
  */
  var waterSquares = {};            // place -> { 'x|y': [waters] }
  var waterSquaresOf = null;        // the GROUND those squares were made from

  function waterSquaresAt(where) {
    var G = groundTable();
    if (G !== waterSquaresOf) { waterSquares = {}; waterSquaresOf = G; }
    if (Object.prototype.hasOwnProperty.call(waterSquares, where)) { return waterSquares[where]; }
    var out = {};
    var list = (G && G.placed && Object.prototype.hasOwnProperty.call(G.placed, where)) ? G.placed[where] : [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      var t = tentFrom([s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], 0, s[9], s[10], 0]);
      var b = s, r = 0;
      for (var c = 0; c < 4; c++) {
        var cxr = c & 1 ? b[9] : b[7], cyr = c & 2 ? b[10] : b[8];
        r = Math.max(r, Math.sqrt(cxr * cxr + cyr * cyr));
      }
      r = r * t.scale;
      var x0 = Math.floor((t.at[0] - r) / FIRE_SQUARE), x1 = Math.floor((t.at[0] + r) / FIRE_SQUARE);
      var y0 = Math.floor((t.at[1] - r) / FIRE_SQUARE), y1 = Math.floor((t.at[1] + r) / FIRE_SQUARE);
      for (var gx = x0; gx <= x1; gx++) {
        for (var gy = y0; gy <= y1; gy++) { (out[gx + '|' + gy] = out[gx + '|' + gy] || []).push(t); }
      }
    }
    waterSquares[where] = out;
    return out;
  }

  // How deep a placed water is over these feet, or -Infinity outside it.
  function placedDeep(t, pos) {
    var n = t.w;
    if (Math.abs(n[2]) < 0.000001) { return -Infinity; }
    var dx = pos[0] - t.at[0], dy = pos[1] - t.at[1];
    var dz = -(n[0] * dx + n[1] * dy) / n[2];
    var top = t.at[2] + dz;
    var x = (t.u[0] * dx + t.u[1] * dy + t.u[2] * dz) / t.scale;
    var y = (t.v[0] * dx + t.v[1] * dy + t.v[2] * dz) / t.scale;
    var b = t.box;
    if (!(x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4])) { return -Infinity; }
    return top - pos[2];
  }

  /*
    'water', 'shallow' or '' for where the server has somebody: the deepest
    water over their feet, of their cell's plane and the placed waters there.
  */
  function waterHere(at, inside) {
    var pos = at.pos;
    if (!at.cell || !Array.isArray(pos) || !isFinite(pos[0]) || !isFinite(pos[1]) || !isFinite(pos[2])) { return ''; }
    var deep = -Infinity;
    var plane = planeHere(at, inside);
    if (typeof plane === 'number' && isFinite(plane)) { deep = plane - pos[2]; }
    var list = waterSquaresAt(at.cell)[Math.floor(pos[0] / FIRE_SQUARE) + '|' + Math.floor(pos[1] / FIRE_SQUARE)] || [];
    for (var i = 0; i < list.length; i++) { deep = Math.max(deep, placedDeep(list[i], pos)); }
    if (!(deep > 0)) { return ''; }
    return deep >= NEEDS.wading.deep ? 'water' : 'shallow';
  }

  /*
    The place as the server measures it, in the front plugin's order of what
    wins. `said` is the client's word, read for the rain alone, out of doors
    on bare ground; a word the meter has no number for, which used to count
    as comfortable, is the open air like any other.
  */
  function placeHere(at, said) {
    var inside = indoorsHere(at);
    var wet = waterHere(at, inside);
    if (wet) { return wet; }
    if (inside) { return 'indoors'; }
    if (snowHere(at)) { return 'snow'; }
    return said === 'rain' ? 'rain' : 'outdoors';
  }

  /*
    THE PLACE MOVES WITH THE PERSON, SETTLED FIRST, like the fire
    (measureFire): asked on every needs tick, so walking out of a door, into
    a river, onto the snow or into the night is measured whatever the client
    says, or does not say. Answers the record, written when any of it
    changed.
  */
  function measurePlace(actorId, n, at) {
    var inside = indoorsHere(at);
    var high = heightHere(at);
    var kind = placeHere(at, n.place);
    var isNight = nightNow(gameNowMs());
    if (kind === n.place && !!n.roof === inside && n.high === high && !!n.night === isNight) { return false; }
    if (kind !== n.place) { moveTo(actorId, n, kind, n.sky); }
    n.roof = inside;
    n.high = high;
    n.night = isNight;
    write(actorId, n);
    return true;
  }

  /*
    Where somebody is standing, as far as temperature cares.

    The client sends this line whenever anything about where it stands
    changes, so the server measures the place the moment it does. Everything
    in it is the server's own measure: the room, the height and the fire
    (#4940, #7805), and the night, the snow underfoot and the water (#8318).
    The client's word is read for the rain alone (placeHere), and its weather
    is the sky it reports, which the season block rolls over out of doors.
  */
  function place(actorId, kind, skyHex) {
    kind = String(kind || '').toLowerCase();
    if (kind && typeof NEEDS.place[kind] !== 'number') { return ''; }
    /*
      SETTLE FIRST, THEN CHANGE IT.

      The meter is worked out from elapsed time against the LAST place, so the
      time somebody spent outdoors has to be banked before they are marked as
      indoors. Moving the field first would retroactively apply the new place
      to the whole time they were standing somewhere else.
    */
    var n = settle(actorId);
    // The client's id is this load order's; what is kept is the weather's
    // plugin and its number in it (#9874).
    var sky = /^[0-9a-f]{1,8}$/i.test(String(skyHex || '')) ? descOfForm(parseInt(skyHex, 16)) : '';
    var isNight = nightNow(gameNowMs());
    var at = whereNow(actorId);
    var hasRoof = indoorsHere(at);
    kind = placeHere(at, kind);
    var high = heightHere(at);
    var away = fireHere(actorId, at).away;
    var tent = tentHere(actorId, at);
    try {
      var Ssn = g.__thornswoodSeason;
      if (Ssn && Ssn.skyAdjust) {
        var rolled = Ssn.skyAdjust(actorId, {
          place: kind, roof: hasRoof, high: high, sky: sky
        });
        if (rolled) {
          if (rolled.sky) { sky = rolled.sky; }
          if (rolled.place) { kind = rolled.place; }
        }
      }
    } catch (eSky) { }
    if (n.place === kind && n.sky === sky && !!n.night === isNight &&
        !!n.roof === hasRoof && n.high === high && n.fire === away && !!n.tent === tent) {
      boilSay(actorId, n);
      return '';
    }
    moveTo(actorId, n, kind, sky, tent);
    n.night = isNight;
    n.roof = hasRoof;
    n.high = high;
    n.fire = away;
    write(actorId, n);
    // A boil under way finishes, or is lost, on the fire as measured now
    // (#1382).
    boilSay(actorId, n);
    // Nothing said for the change itself. Walking indoors is not news; the
    // band crossing that follows it is, and the tick says that.
    return '';
  }

  /*
    THE PLACE AND THE SKY CHANGE HERE, AND ONLY HERE (#3136), on a record
    already settled up to now: place() for what the client says, and the
    tick for a new roll of the sky (the season block's skyAdjust). The record
    is changed and not written; the caller writes it.

    Leaving the rain or the water starts the 3 minutes of wet, from what
    that place was worth with its water (#1382). Going back in ends them.

    Until #3136 the tick changed the place itself, before settling, so the
    stretch since the last settle was charged at the new place, and a roll
    that took the rain away dried somebody at once, with no 3 minutes.
  */
  function moveTo(actorId, n, kind, sky, tent) {
    if (typeof tent !== 'boolean') { tent = !!n.tent; }
    var wasWet = wetNow(n), nowWet = !!NEEDS.wetPlaces[underTent(kind, tent)];
    if (wasWet && !nowWet) {
      n.wetFrom = Date.now();
      n.wetPlace = NEEDS.place[placeWord(n)] + waterKind(actorId, n);
    } else if (nowWet) {
      n.wetFrom = 0;
      n.wetPlace = null;
    }
    n.place = kind;
    n.sky = sky;
    n.tent = tent;
  }

  // ------------------------------------------------------------ the water --
  /*
    COLLECT, BOIL, DRINK (#1382). The game cannot write where water came from
    on a bottle, so the server keeps it: how many bottles from each source
    somebody carries, on the needs record. A bottle bought at an inn was never
    counted here, so it is safe, which is what drink.md says an inn is.
  */
  function waterOwn(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  function wellsUsed(v) {
    var out = {};
    if (!v || typeof v !== 'object') { return out; }
    var keep = Date.now() - NEEDS.wellCooldownMinutes * 60000;
    for (var k in v) {
      if (waterOwn(v, k) && typeof v[k] === 'number' && v[k] > keep) { out[k] = v[k]; }
    }
    return out;
  }

  var waterIds = null;
  function waterId(which) {
    if (!waterIds) {
      waterIds = {};
      try { waterIds.empty = idOf(NEEDS.waterItems.empty) || 0; } catch (e) { waterIds.empty = 0; }
      try { waterIds.full = idOf(NEEDS.waterItems.full) || 0; } catch (e) { waterIds.full = 0; }
      try { waterIds.river = idOf(NEEDS.waterItems.river) || 0; } catch (e) { waterIds.river = 0; }
    }
    return waterIds[which] || 0;
  }
  function isWaterItem(baseId) { return !!baseId && (baseId === waterId('full') || baseId === waterId('river')); }

  function nearFire(n) {
    var d = Number(n && n.fire);
    return isFinite(d) && d >= 0 && d < (NEEDS.fire.reach || 1);
  }

  function packEntries(actorId) {
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { inv = null; }
    return (inv && Array.isArray(inv.entries)) ? inv.entries : null;
  }

  // The bottles of river water in the pack, by their record (#4790).
  function riverHeld(actorId) {
    var river = waterId('river'), entries = packEntries(actorId) || [], c = 0;
    if (!river) { return 0; }
    for (var i = 0; i < entries.length; i++) {
      if (entries[i] && entries[i].baseId === river) { c += Math.max(0, Number(entries[i].count) || 0); }
    }
    return c;
  }

  /*
    A FINISHED BOIL (#4790): every bottle of river water in the pack becomes
    Clean Water, in one write of the pack, but keep: the one a drink is
    taking as the boil finishes stays river water for the engine to take
    off after the drink (MpActor::OnEquip takes it by its record). Answers
    how many were boiled, the kept one among them.
  */
  function boilCarried(actorId, keep) {
    var river = waterId('river'), full = waterId('full');
    var entries = packEntries(actorId);
    if (!river || !full || !entries) { return 0; }
    var held = 0, out = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e && e.baseId === river) { held += Math.max(0, Number(e.count) || 0); continue; }
      out.push(e);
    }
    var left = Math.min(held, Math.max(0, keep || 0));
    var moved = held - left;
    if (!held) { return 0; }
    if (moved > 0) {
      var plain = null;
      for (var j = 0; j < out.length; j++) {
        var o = out[j];
        if (o && o.baseId === full && Object.keys(o).every(function (k) { return k === 'baseId' || k === 'count'; })) {
          plain = o; break;
        }
      }
      if (plain) { plain.count = (Number(plain.count) || 0) + moved; } else { out.push({ baseId: full, count: moved }); }
    }
    if (left > 0) { out.push({ baseId: river, count: left }); }
    try { mp.set(actorId, 'inventory', { entries: out }); } catch (e2) {
      log('needs: could not boil the water of', Number(actorId).toString(16) + ':', e2);
      return 0;
    }
    return held;
  }

  /*
    Fill one empty bottle at a well somebody activated. wellKey is the
    activated reference, so the cooldown is per well and per person.
  */
  function fillAtWell(actorId, wellKey) {
    var n = settle(actorId);
    if (waterOwn(n.wellAt, wellKey)) {
      var left = Math.ceil((n.wellAt[wellKey] + NEEDS.wellCooldownMinutes * 60000 - Date.now()) / 60000);
      return 'You have drawn from this well today. Try another well, or wait ' +
             left + (left === 1 ? ' minute.' : ' minutes.');
    }
    var refused = fillBottle(actorId, NEEDS.waterItems.full);
    if (refused !== null) { return refused; }
    n.wellAt[wellKey] = Date.now();
    write(actorId, n);
    return 'You fill a bottle at the well. The water is clean.';
  }

  /*
    An empty bottle swapped for a full one, of the record fullDesc (#4790).
    Answers null when it filled, else what to tell them, '' when the bottles
    are not known at all.
  */
  function fillBottle(actorId, fullDesc) {
    var empty = waterId('empty'), full = 0;
    try { full = idOf(fullDesc) || 0; } catch (e) { full = 0; }
    if (!empty || !full) { return ''; }
    if (typeof takeItemById !== 'function' || !takeItemById(actorId, empty, 1)) {
      return 'You need an empty bottle to draw water.';
    }
    if (typeof addItem !== 'function' || !addItem(actorId, fullDesc, 1)) {
      if (typeof addItem === 'function') { addItem(actorId, NEEDS.waterItems.empty, 1); }
      return 'The bottle would not fill.';
    }
    return null;
  }

  // At the water bucket by a river or a lake (#1382): a bottle of River
  // Water, to boil (#4790).
  function fillAtRiver(actorId) {
    var refused = fillBottle(actorId, NEEDS.waterItems.river);
    if (refused !== null) { return refused; }
    return 'You fill a bottle from the water. Boil it before you drink it.';
  }

  /*
    Something was activated (mp.onActivate). A well activator fills a bottle;
    a cooking spot starts boiling whatever unboiled water is carried. Answers
    a line, or '' when this press is none of the water's business. Never
    refuses anything: the cooking menu opens the way it always has.
  */
  function activatedWater(actorId, refrDesc, baseDesc, benchKeyword) {
    if (baseDesc && NEEDS.wellActivators.indexOf(baseDesc) !== -1) {
      return fillAtWell(actorId, String(refrDesc || baseDesc));
    }
    if (baseDesc && NEEDS.riverActivators.indexOf(baseDesc) !== -1) {
      return fillAtRiver(actorId);
    }
    if (benchKeyword && benchKeyword === NEEDS.cookKeyword) {
      var n = settle(actorId);
      if (!riverHeld(actorId) || typeof n.boilFrom === 'number') { return ''; }
      n.boilFrom = Date.now();
      n.boilFire = nearFire(n);
      write(actorId, n);
      return 'You set your water over the fire. Stay by it for a minute.';
    }
    return '';
  }

  // A boil under way: done after a minute at the fire, lost if they left it.
  // Writes and answers a line when something changed, or ''. keep is the
  // bottle of river water a drink is taking, left for the engine (boilCarried);
  // done.boiled says whether the boil finished.
  function boilCheck(actorId, n, keep, done) {
    if (typeof n.boilFrom !== 'number') { return ''; }
    if (n.boilFire && !nearFire(n)) {
      n.boilFrom = null;
      n.boilFire = false;
      write(actorId, n);
      return 'You left the fire, and the water did not boil.';
    }
    if (Date.now() - n.boilFrom < NEEDS.boilSeconds * 1000) { return ''; }
    var moved = boilCarried(actorId, keep);
    n.boilFrom = null;
    n.boilFire = false;
    write(actorId, n);
    if (done) { done.boiled = true; }
    // The river water can have gone from the pack before the minute was up
    // (drunk, handed on or dropped): with nothing boiled there is nothing to
    // say.
    return moved ? 'The water has boiled. It is safe to drink.' : '';
  }

  /*
    EVERYTHING AT THE FIRE, in one order, wherever it is settled from (#2675):
    a hair dye steeping there first, then the boil. The steep takes a bottle
    of Clean Water from the pack as its recipe says, and the boil reads the
    pack after it. Answers the lines, the record as it now is and whether a
    boil finished. boilSay and a drink both come here, so a drink before the
    next place report settles the fire first; keep is a drink's bottle of
    river water (boilCheck).
  */
  function fireSettle(actorId, n, keep) {
    var lines = [];
    var D = g.__thornswoodHairDye;
    if (D && D.fireCheck) {
      var dyeLine = '';
      try { dyeLine = D.fireCheck(actorId, nearFire(n)) || ''; } catch (eDye) { log('the hair dye steep threw:', eDye); }
      if (dyeLine) { lines.push(dyeLine); n = settle(actorId); }
    }
    var done = { boiled: false };
    var line = boilCheck(actorId, n, keep, done);
    if (line) { lines.push(line); }
    return { lines: lines, n: n, boiled: done.boiled };
  }

  function boilSay(actorId, n) {
    var lines = fireSettle(actorId, n).lines;
    for (var i = 0; i < lines.length; i++) {
      if (typeof say === 'function') { try { say(actorId, lines[i]); } catch (e) { } }
    }
    return lines.join(' ');
  }

  /* Whether the client last said a fire is in reach, without settling (#2675). */
  function fireNear(actorId) { return nearFire(read(actorId)); }

  // A cooking pot is real furniture measured from winning content records;
  // its heat is still checked from the fire table independently.
  function preservingHeat(actorId) {
    var at=whereNow(actorId);
    var away=fireHere(actorId,at).away;
    var fire=away>=0 && away<(NEEDS.fire.reach || 1);
    if (!at.cell || !Array.isArray(at.pos)) return {fire:fire,pot:false};
    var table=typeof FIRE_SPOTS!=='undefined' && FIRE_SPOTS && FIRE_SPOTS.cookingPots || {};
    var spots=table[at.cell] || [], reach=NEEDS.fire.reach || 1;
    var pot=spots.some(function(p){
      return Math.hypot(p[0]-at.pos[0],p[1]-at.pos[1],p[2]-at.pos[2])<reach;
    });
    return {fire:fire,pot:pot};
  }

  /*
    A BOTTLE DRUNK, judged by its own record (#4790): River Water is the
    river's row unless a boil finished as it went down, Clean Water is
    clean. The fire is settled first, with the river bottle being drunk kept
    for the engine to take off.
  */
  function drankWater(actorId, baseId) {
    var river = !!baseId && baseId === waterId('river');
    var atFire = fireSettle(actorId, settle(actorId), river ? 1 : 0);
    var first = atFire.lines.join(' ');
    var src = river && !atFire.boiled ? 'river' : 'safe';
    var row = NEEDS.waterSource[src];
    ate(actorId, 'drink', row.thirst);
    if (row.fouled) {
      var H = g.__thornswoodHurt;
      if (H && H.exposed) { H.exposed(actorId, 'fouled', row.fouled); }
    }
    var said = row.fouled ? 'The water tastes of where it came from.' : 'Clean water.';
    return first ? first + ' ' + said : said;
  }

  // ------------------------------------------------------------ the verbs --

  /** Something was eaten or drunk. Answers a line worth saying, or ''. */
  function ate(actorId, kind, amount) {
    if (SURVIVAL_PAUSED) { return ''; }
    var n = settle(actorId);
    var was = { food: bandOf(n.food), drink: bandOf(n.drink), rest: bandOf(n.rest) };
    if (kind === 'ale') {
      n.drink = clamp(n.drink + NEEDS.ale.drink);
      n.rest = clamp(n.rest + NEEDS.ale.rest);
    } else if (kind === 'drink') {
      n.drink = clamp(n.drink + (Number(amount) || NEEDS.drink.def));
    } else {
      return meal(actorId, { food: amount }).line;
    }
    write(actorId, n);
    crossed(actorId, was, n);
    return '';
  }

  /*
    A MEAL, ALL OF IT IN ONE PLACE (#1382). docs/systems/food.md: "Eating
    takes 8 seconds. Another meal in that window does nothing. At 90 hunger
    or above, another meal does not raise the meter and starts food sickness
    instead." row is what the meal is worth: food, and for a group a soup's
    drink or raw meat's sick. A meal refused inside the 8 seconds gives
    nothing at all, so a soup's thirst and raw meat's risk are decided here
    with the hunger rather than after it. Answers { taken, full, line }: taken
    is false only inside the 8 seconds, and full is true when the meal sat
    badly on a full stomach and raised nothing.
  */
  function meal(actorId, row) {
    var n = settle(actorId);
    var was = { food: bandOf(n.food), drink: bandOf(n.drink), rest: bandOf(n.rest) };
    var ateAt = Date.now();
    if (n.eatUntil && ateAt < n.eatUntil) { return { taken: false, line: '' }; }
    n.eatUntil = ateAt + NEEDS.meal.eatSeconds * 1000;
    var hurt = g.__thornswoodHurt;
    if (!SURVIVAL_PAUSED && n.food >= NEEDS.meal.fullAt) {
      // Full: the meter does not rise, and the meal starts food sickness.
      write(actorId, n);
      if (hurt && hurt.exposed) { hurt.exposed(actorId, 'food', 'full'); }
      return { taken: true, full: true, line: 'You are already full. It sits badly.' };
    }
    // A row's food of 0 is no hunger at all (spoiled food, #3163), not the default.
    if (!SURVIVAL_PAUSED) {
      n.food = clamp(n.food + (row.food === 0 ? 0 : (Number(row.food) || NEEDS.food.def)));
      if (row.drink) { n.drink = clamp(n.drink + Number(row.drink)); }
    }
    write(actorId, n);
    if (row.sick && hurt && hurt.exposed) { hurt.exposed(actorId, 'food', row.sick); }
    crossed(actorId, was, n);
    return { taken: true, line: '' };
  }

  /*
    A drug went down (#1382): the window starts again from now, and one more
    crash is owed when it ends. See NEEDS.drug.
  */
  function dosed(actorId) {
    var n = settle(actorId);
    var now = Date.now();
    n.drugUntil = now + NEEDS.drug.holdMinutes * 60000;
    n.drugCrash = (Number(n.drugCrash) || 0) + 1;
    // Counted toward withdrawal (#3153).
    n.doses = dosesOfDay(n.doses, now).concat([now]);
    n.look = lookNow(n, now);
    n.drugged = true;
    write(actorId, n);
  }

  /*
    THE DOSES OF THE LAST DAY (#3153): when each went down, in order, the ones
    older than NEEDS.drug.withdrawal.dayHours before now let go. Kept on the
    needs record so a withdrawal is counted across logins.
  */
  function dosesOfDay(list, now) {
    var from = now - NEEDS.drug.withdrawal.dayHours * 3600000;
    var out = [];
    if (!Array.isArray(list)) { return out; }
    for (var i = 0; i < list.length; i++) {
      var t = Number(list[i]);
      if (t > from && t <= now) { out.push(t); }
    }
    return out;
  }

  /* The doses as stored, numbers only: dosed() is what lets old ones go. */
  function dosesKept(list) {
    var out = [];
    if (!Array.isArray(list)) { return out; }
    for (var i = 0; i < list.length; i++) {
      var t = Number(list[i]);
      if (t > 0 && isFinite(t)) { out.push(t); }
    }
    return out;
  }

  /* How many of the doses fall in the day that ends with the last one. */
  function usesOfDay(list) {
    if (!list || !list.length) { return 0; }
    var last = list[list.length - 1];
    var from = last - NEEDS.drug.withdrawal.dayHours * 3600000;
    var count = 0;
    for (var i = 0; i < list.length; i++) { if (list[i] > from) { count++; } }
    return count;
  }

  /*
    WHAT THE SCREEN SHOWS (#3153). Patrick, 22 Oct 2026: "I also want visual
    affects" for drunk, high, hangover and withdrawal. One at a time, because
    Skyrim keeps one cross fade modifier: the high over being drunk, because
    it is the shorter and sharper of the two and the drunk is still there
    when it ends, and either of those over an after-effect. The HUD script
    hands the word to the front plugin, which draws the content plugin's
    record for it.
  */
  function lookNow(n, now) {
    if (n.drugUntil > now) { return 'high'; }
    if (n.drunk) { return 'drunk'; }
    if (n.withdrawalUntil > now) { return 'withdrawal'; }
    if (n.hangoverUntil > now) { return 'hangover'; }
    return '';
  }

  /*
    DRUNK (#1382): the third ale or more, and the last still counting. See
    NEEDS.ale.drunkFrom.
  */
  function drunkNow(n, now) {
    return (Number(n.ale) || 0) >= NEEDS.ale.drunkFrom && typeof n.aleAt === 'number' &&
      (now - n.aleAt) <= NEEDS.ale.sober * 60000;
  }

  /*
    A tea went down (#1382): the same, with the tea's own window and crash.
    See NEEDS.tea.
  */
  function steeped(actorId) {
    var n = settle(actorId);
    n.teaUntil = Date.now() + NEEDS.tea.holdMinutes * 60000;
    n.teaCrash = (Number(n.teaCrash) || 0) + 1;
    write(actorId, n);
  }

  /*
    A REMEDY ENDS A HANGOVER (#1382). docs/systems/drink.md: hung over "until
    you sleep or drink a remedy an alchemist made". The remedy an alchemist
    makes is the Physicker's Remedy, used from the wounds panel, so the
    panel asks here whether there is a hangover to clear and clears it.
  */
  function hungOver(actorId) {
    var n = read(actorId);
    return !!(n && n.hangoverUntil > Date.now());
  }

  function soberUp(actorId) {
    var n = settle(actorId);
    var now = Date.now();
    if (!(n.hangoverUntil > now)) { return false; }
    n.hangoverUntil = 0;
    n.look = lookNow(n, now);
    write(actorId, n);
    pushEffects(actorId);
    hangoverCare(actorId);
    return true;
  }

  // Staff's scene tool changes the source state, not just the screen effect.
  // Keep food, drink, rest, temperature, tea, injuries and diseases intact.
  function clearIntoxication(actorId) {
    var n = read(actorId);
    if (!n) { throw new Error('The needs record is unavailable.'); }
    n.ale = 0; n.aleAt = null; n.aleHelpUntil = 0; n.drunk = false;
    n.drugUntil = 0; n.drugCrash = 0; n.drugged = false; n.doses = [];
    n.withdrawalUntil = 0; n.hangoverUntil = 0; n.look = '';
    write(actorId, n);
    pushEffects(actorId); hangoverCare(actorId);
  }

  /* The injury block's line and look prompt row, for a hangover (careOf). */
  function hangoverCare(actorId) {
    var hurtC = g.__thornswoodHurt;
    if (hurtC && hurtC.careChanged) { hurtC.careChanged(actorId); }
  }

  /** Sitting down, or getting up. kind is '' to stop. */
  function resting(actorId, kind) {
    var n = settle(actorId);
    kind = String(kind || '');
    if (kind && !NEEDS.recover[kind]) { return ''; }
    if (n.resting === kind) { return ''; }
    n.resting = kind;
    write(actorId, n);
    if (!kind) { return ''; }
    var extra = bardNear(actorId) ? ' The music helps.' : '';
    return 'You settle down to rest.' + extra;
  }

  /*
    A piece of work was done, so it costs rest. See NEEDS.work.

    BY THE RANK OF THE WORK (#4955). professions.md: "A swing of your own
    work also costs rest, by the rank you are climbing". key is what the work
    was counted under, the same key creditWork hands the rules (a class verb
    such as 'mine', a class, a half or a school), and the cost is the rank
    held in that one. It used to walk every rank the character held and
    charge the highest, so a Master Miner working their novice half paid the
    master's 0.6 rather than 1.5. Work in something they hold no rank in is
    novice work.

    crossed() says it when the cost crossed a band, because getting tired
    enough to matter is worth being told about and every swing before that is
    not.
  */
  function worked(actorId, key) {
    if (SURVIVAL_PAUSED || ignoresNeeds(actorId)) { return; }
    var n = settle(actorId);
    var was = { food: bandOf(n.food), drink: bandOf(n.drink), rest: bandOf(n.rest),
                temp: tempBand(n.temp).name };
    var rank = 'novice';
    var P = g.__thornswoodProgression;
    var C = g.__thornswoodCharacter;
    if (P && C && C.stateOf && key) {
      var s = C.stateOf(actorId);
      var held = s ? P.rankOf(s, P.classFor(key) || key) : null;
      if (held) { rank = held; }
    }
    var cost = NEEDS.work[rank];
    if (typeof cost !== 'number') { cost = NEEDS.work.novice; }
    var grp = (P && P.xpGroupOf && key) ? P.xpGroupOf(key) : null;
    var by = (grp && NEEDS.workBy && Object.prototype.hasOwnProperty.call(NEEDS.workBy, grp)) ? Number(NEEDS.workBy[grp]) : 1;
    if (isFinite(by) && by >= 0) { cost = cost * by; }
    n.rest = clamp(n.rest - cost);
    n.worked = Date.now();
    write(actorId, n);
    crossed(actorId, was, n);
  }

  /** The server saw them playing. See bardNear and bardSeen. */
  function bard(actorId) {
    BARDS[actorId] = Date.now();
  }

  /*
    They logged out in a bed, so they come back rested. Blade's bonus, and
    exhaustion.md: "Logging out in a real bed fills rest to 100 when you come
    back, and puts 25 back on hunger and on thirst."

    Called by settle at somebody's arrival (see here, above settle), on the
    meters it has just brought up to now and with how long they were away.
    What a night gives is NEEDS.away's row for where they were resting when
    they were last seen (#2246), and it counts when they were away at least
    NEEDS.sleptFor. Answers the line to say, or ''. n is changed in place and
    settle writes it.

    The time away is settled first, the ordinary way: hunger and thirst fell
    while they were gone and the 25 is put back on what is left, as the page
    says. The first version of this read the meters without settling them, so
    a night away would have cost no hunger at all.

    #1606: this was written and exported and nothing ever called it. Its
    comment named the character block's first sight of somebody as the
    caller, and that call was never written; the first commit of this
    repository already has it without one.
  */
  function arrived(n, away) {
    if (!(away >= NEEDS.sleptFor)) { return ''; }
    var row = awayRow(n.resting);
    var rest = Number(row.rest) || 0, food = Number(row.food) || 0, drink = Number(row.drink) || 0;
    if (!(rest > 0) && !(food > 0) && !(drink > 0)) { return ''; }
    if (n.rest < rest) { n.rest = clamp(rest); }
    n.food = clamp(n.food + food);
    n.drink = clamp(n.drink + drink);
    n.resting = '';
    return n.rest >= 100 ? 'You slept well. You are rested.' : 'You slept, though not well.';
  }

  /*
    A meter after the time away: down by what the clock took, and never under
    the row's floor unless it was already there (#2246).
  */
  function awayDrain(v, took, floor) {
    var after = clamp(v - took);
    if (floor > 0 && v > floor && after < floor) { after = floor; }
    return v <= floor ? clamp(v) : after;
  }

  /*
    NEEDS.away's row for a kind of rest, or up for somebody who was resting
    nowhere. A kind the table does not name is up: it was never given
    anything for the time away.
  */
  function awayRow(kind) {
    kind = String(kind || '');
    if (kind && Object.prototype.hasOwnProperty.call(NEEDS.away, kind)) { return NEEDS.away[kind]; }
    return NEEDS.away.up;
  }

  /*
    What logging out now would do, in words, for the Body page in the Esc menu (#2246).
    Worked out from the same NEEDS.away row that settle and arrived read at
    the arrival, so a change of numbers changes the page with it.
  */
  function awayWords(kind) {
    var row = awayRow(kind);
    var drain = Number(row.drain), floor = Number(row.floor) || 0;
    if (!(drain >= 0)) { drain = 1; }
    var words;
    if (drain <= 0) {
      words = 'Log out now and nothing runs down while you are away.';
    } else {
      words = 'Log out now and hunger, thirst and rest fall at ' +
        (drain >= 1 ? 'the full pace' : (drain === 0.5 ? 'half the pace' : Math.round(drain * 100) + ' per cent of the pace')) +
        ' while you are away' +
        (floor > 0 ? ', and the time away takes none of them below ' + floor + '.' : '.');
    }
    var rest = Number(row.rest) || 0, food = Number(row.food) || 0, drink = Number(row.drink) || 0;
    var gives = [];
    if (rest >= 100) { gives.push('rest is full'); } else if (rest > 0) { gives.push('rest is at least ' + rest); }
    if (food > 0 && food === drink) { gives.push(food + ' goes back on hunger and thirst'); }
    else {
      if (food > 0) { gives.push(food + ' goes back on hunger'); }
      if (drink > 0) { gives.push(drink + ' goes back on thirst'); }
    }
    if (gives.length) {
      words += ' Away ' + Math.round(NEEDS.sleptFor / 60000) + ' minutes or more and ' +
        gives.join(' and ') + ' when you come back.';
    }
    return words;
  }

  /** Too tired to make anything. See CRAFT_REST. */
  function tooTiredToCraft(actorId) {
    if (SURVIVAL_PAUSED || ignoresNeeds(actorId)) { return false; }
    var n = settle(actorId);
    return n.rest < CRAFT_REST;
  }

  /*
    The line a craft is refused with when tooTiredToCraft says so, or ''
    (#1676). exhaustion.md: "Under 15, crafting is refused." Every way of
    making something asks this one: a bench's own menu (mp.onCraft), a key
    cut at a forge, and a kiln burned by pressing it. Mining, chopping,
    fishing and the other class verbs do not.
  */
  function craftRefusal(actorId) {
    if (!tooTiredToCraft(actorId)) { return ''; }
    return 'You are too tired to make anything: your Rest is under ' + CRAFT_REST + '. ' +
           'Sit down, or lie down in a bed, first.';
  }

  function ignoresNeeds(actorId) {
    try { return mp.get(actorId,'isGodMode') === true; }
    catch (e) { return false; }
  }

  function godmodeChanged(actorId) {
    var hurt = g.__thornswoodHurt;
    if (hurt && hurt.clearFireExposure) { hurt.clearFireExposure(actorId); }
    pushEffects(actorId);
  }

  /*
    A band crossing is the only thing worth interrupting somebody for.

    The same rule the seam and the chopping block settled on: a line every time
    a number moves is a wall of text over the thing you are trying to watch. A
    meter that has dropped a band has changed what the character can do, and
    that is news; a meter that went from 61 to 60 is not.
  */
  /*
    ================= AND THE BAND HAS TO REACH THE CHARACTER ==============

    Patrick, 23 September: "I also don't think the different levels are
    actually doing any of the defects".

    He is right and the penalties were never the problem: TEMP_COST and COST
    are real and correct, and effects() adds them up properly. They ride to
    the client on the skills panel, because the client applies every actor
    value in panel.effects and a penalty is a negative number in the same
    map. And the panel is only written when the CHARACTER changes: a rank, a
    class, a point spent.

    Getting cold is not a character change. So somebody could walk from Fine
    into Weary, Bad and Spent and the numbers on their actor never moved,
    because nothing wrote the panel. The whole system was computed every
    twenty seconds and thrown away.

    So a band change asks the character block to redraw. It is the one call
    that exists for exactly this, it already holds back a write that would
    not change anything, and a band change is at most a handful of times an
    evening per person.
  */
  function pushEffects(actorId, savedOnly) {
    try {
      var c = g.__thornswoodCharacter;
      if (!c || !c.stateOf || !c.writeState) { return; }
      var s = projectionCharacter(actorId, savedOnly);
      if (!s) { return; }
      // redraw, because the rules state has not changed and the panel
      // signature would hold the write back. What changed is underneath it.
      c.writeState(actorId, s, true);
    } catch (e) { }
  }

  /*
    THE PAUSE, SWITCHED WHILE THE SERVER RUNS (#10731). The server menu settles
    everybody in the world first, so the time up to now is banked under the old
    answer, then calls setPaused, then pauseSaid for each of them: their record
    says which it is, so the clocks start from now and the bar draws it. A
    record written while paused and read after counts from its next settle, the
    same as over a restart (projectNeeds).
  */
  function setPaused(on) {
    if (SURVIVAL_PAUSED === !!on) { return; }
    SURVIVAL_PAUSED = !!on;
    nlog('hunger, thirst and rest', SURVIVAL_PAUSED ? 'are paused' : 'count again');
  }
  function pauseSaid(actorId) {
    var n = read(actorId);
    if (!n || n.survivalPaused === SURVIVAL_PAUSED) { return; }
    n.survivalPaused = SURVIVAL_PAUSED;
    // read() drops this one, and without it the bars come up during creation.
    if (inCreation(actorId)) { n.creating = true; }
    write(actorId, n);
  }

  /*
    A band crossed: the character pays for it, and the chat says so to
    somebody who hid the needs bars (#10760, Patrick 28 Dec 2026). The bars
    show the same thing, so a chat that says it too repeats them. Whether they
    are hidden is a setting in that person's own game (NeedsBars), so the line
    goes out marked 'needs' and thornswood-chat.js keeps it only there.
  */
  function crossed(actorId, was, n) {
    var lines = [];
    var now = { food: bandOf(n.food), drink: bandOf(n.drink), rest: bandOf(n.rest) };
    /*
      THE TEMPERATURE BAND IS IN HERE TOO, and it is the one that moves most.
      was.temp is undefined for a caller that did not measure it, and an
      undefined never equals a name, so the first tick after this shipped
      pushes once and then only on a real change.
    */
    var tempNow = tempBand(n.temp).name;
    var moved = (was.food !== now.food) || (was.drink !== now.drink) ||
                (was.rest !== now.rest) || (was.temp !== tempNow);
    if (moved) { pushEffects(actorId); }
    var words = {
      food: { weary: 'You are getting hungry.', bad: 'You are hungry.', spent: 'You are starving.', fine: 'You have eaten enough.' },
      drink: { weary: 'You are getting thirsty.', bad: 'You are thirsty.', spent: 'You are parched.', fine: 'Your thirst is gone.' },
      rest: { weary: 'You are tiring.', bad: 'You are tired.', spent: 'You are exhausted.', fine: 'You feel rested.' }
    };
    var order = ['fine', 'weary', 'bad', 'spent'];
    for (var k in words) {
      if (!Object.prototype.hasOwnProperty.call(words, k)) { continue; }
      if (was[k] === now[k]) { continue; }
      // Only say it when it got worse, or when it came all the way back to
      // fine. Every step of recovery is a sentence nobody asked for.
      if (order.indexOf(now[k]) > order.indexOf(was[k]) || now[k] === 'fine') {
        lines.push(words[k][now[k]]);
      }
    }
    if (!lines.length || !g.__thornswoodToProfile) { return; }
    var pid = 0;
    try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return; }
    if (pid) { g.__thornswoodToProfile(pid, lines.join(' '), 'needs'); }
  }

  // --------------------------------------------------------------- the tick

  /*
    Every twenty seconds, for everybody online.

    The meters do not need this: settle works the arithmetic out from elapsed
    time whenever anybody asks. What this is for is NOTICING, so somebody who
    has been standing still for an hour is told they are hungry rather than
    finding out when they next open the panel.

    IT IS ALSO WHAT REDRAWS THE HUD, which is why it used to be a minute and is
    not any more. settle is the only thing that writes the property the HUD
    reads, so at a minute the temperature number moved once a minute: walk up
    to a fire and the screen sits there saying Fine 50 for the best part of a
    minute before anything happens, which reads as broken whatever the
    arithmetic is doing underneath. Twenty seconds is three reads per person
    per minute and the bar visibly climbs.
  */
  var TICK_MS = 20000;

  function tick() {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    // Whoever has left arrives again at their next settle (#1606).
    for (var h in here) {
      if (Object.prototype.hasOwnProperty.call(here, h) && online.indexOf(Number(h)) === -1) {
        delete here[h];
      }
    }
    // And the clothes their meter ran on (#6479).
    for (var wk in wornWarmth) {
      if (Object.prototype.hasOwnProperty.call(wornWarmth, wk) && online.indexOf(Number(wk)) === -1) {
        delete wornWarmth[wk];
      }
    }
    // And how they were moving (#6479).
    for (var mk in movedOf) {
      if (Object.prototype.hasOwnProperty.call(movedOf, mk) && online.indexOf(Number(mk)) === -1) {
        delete movedOf[mk];
      }
    }
    // And the square their fires were taken for.
    for (var fk in fireSquareOf) {
      if (Object.prototype.hasOwnProperty.call(fireSquareOf, fk) && online.indexOf(Number(fk)) === -1) {
        delete fireSquareOf[fk];
      }
    }
    // And what the server saw of their fire goes with them (#4722).
    [coalsAt, caughtUntil, burnRefusedSaid].forEach(function (book) {
      for (var b in book) {
        if (Object.prototype.hasOwnProperty.call(book, b) && online.indexOf(Number(b)) === -1) { delete book[b]; }
      }
    });
    bardSeen(online);
    for (var i = 0; i < online.length; i++) {
      var who = online[i];
      try {
        var before = read(who);
        if (!before) { settle(who); continue; }
        var was = { food: bandOf(before.food), drink: bandOf(before.drink),
                    rest: bandOf(before.rest), temp: tempBand(before.temp).name };
        // Settled first, at the place the time was spent in, and then the
        // sky's new roll moves them (#3136). See moveTo.
        var n = settle(who, Date.now());
        // The room, the height, the water, the snow underfoot and the night,
        // from the cell, the position and the clock the server has (#7805,
        // #8318), before the sky is rolled for wherever that is.
        var at = whereNow(who);
        measurePlace(who, n, at);
        // Only the season block's answer is caught: a refused write of the
        // move goes up and stops this person's tick (#5999).
        var rolled = null;
        try {
          var Ssn = g.__thornswoodSeason;
          if (Ssn && Ssn.skyAdjust) { rolled = Ssn.skyAdjust(who, n); }
        } catch (eSky) { nlog('the sky for', who.toString(16), 'failed:', eSky); rolled = null; }
        if (rolled) {
          var toSky = rolled.sky ? rolled.sky : n.sky;
          var toPlace = rolled.place ? rolled.place : n.place;
          if (toSky !== n.sky || toPlace !== n.place) {
            moveTo(who, n, toPlace, toSky);
            write(who, n);
          }
        }
        // And the fire, measured from where they stand now (#4940), so
        // walking away from one cools them whatever their client says.
        if (measureFire(who, n, at)) { boilSay(who, n); }
        // The ale help running out changes the character, not a band (#1382).
        if (n.aleHelpUntil && Date.now() >= n.aleHelpUntil) {
          n.aleHelpUntil = 0;
          write(who, n);
          pushEffects(who);
        }
        // And a cooked meal's help running out (#2682).
        if (n.mealHelpUntil && Date.now() >= n.mealHelpUntil) {
          n.mealHelp = '';
          n.mealHelpUntil = 0;
          n.mealFeast = false;
          write(who, n);
          pushEffects(who);
        }
        // And a burnt meal's slow stamina (#2906).
        if (n.burntUntil && Date.now() >= n.burntUntil) {
          n.burntUntil = 0;
          write(who, n);
          pushEffects(who);
        }
        // And a hangover or withdrawal running out (#3153). A hangover over
        // is also nothing left for a remedy to tend.
        if (n.hangoverUntil && Date.now() >= n.hangoverUntil) {
          n.hangoverUntil = 0;
          write(who, n);
          pushEffects(who);
          hangoverCare(who);
        }
        if (n.withdrawalUntil && Date.now() >= n.withdrawalUntil) {
          n.withdrawalUntil = 0;
          write(who, n);
          pushEffects(who);
        }
        crossed(who, was, n);
      } catch (e) {
        // One person's tick going wrong stops theirs and not everybody's,
        // and is said (#5999). A refused write has said itself in write().
        if (!(e && e.notSaved)) { nlog('the needs tick for', Number(who).toString(16), 'failed:', e); }
      }
    }
  }

  /*
    THE FIRE, MEASURED EVERY SECOND FROM WHERE THE SERVER HAS YOU (#6479).

    Patrick, 7 December: "Temperature is reactive to distance of things like
    fire". The fire was measured at the 20 second tick and on a /place line,
    and the client sends one only when its own fire probe's distance moves.
    That probe knows 44 kinds of fire and the server's table every lit fire
    placed in the load order, so walking up to a fire the probe does not
    know sent nothing, and the warmth arrived at the next tick, up to 20
    seconds later, in one step.

    Now the server asks itself every NEEDS.fire.every, out of its own table
    and the position it already holds, and once somebody has moved
    NEEDS.fire.step nearer or further, or into or out of reach, settles
    them at the old distance and writes the new one. Nobody's client is
    asked anything.
  */
  function fireMoved(was, away) {
    var had = typeof was === 'number' && was >= 0, has = away >= 0;
    if (had !== has) { return true; }
    return had && Math.abs(was - away) >= NEEDS.fire.step;
  }

  /*
    The band somebody is moving in now, out of where the server has them a
    second ago and now (NEEDS.activity). Keeps movedOf's place and still
    clock; the band itself is moved by fireTick, after it settles.
  */
  function movedBand(actorId, n, at) {
    var A = NEEDS.activity, now = Date.now();
    var working = !!(n && n.worked && (now - n.worked) < NEEDS.workFor);
    var pos = at.pos, cell = at.cell;
    var m = movedOf[actorId];
    if (!Array.isArray(pos) || !isFinite(pos[0])) { return working ? 'work' : (m ? m.band : ''); }
    if (!m || m.cell !== cell) {
      // A door or a load: the old place says nothing about the new one.
      movedOf[actorId] = { pos: pos.slice(0, 3), cell: cell, at: now, stillSince: now, band: m ? m.band : '' };
      return working ? 'work' : movedOf[actorId].band;
    }
    var dt = (now - m.at) / 1000;
    var dx = pos[0] - m.pos[0], dy = pos[1] - m.pos[1];
    var went = Math.sqrt(dx * dx + dy * dy);
    m.pos = pos.slice(0, 3); m.at = now;
    // Work is not standing still, wherever the hands are.
    if (went >= A.stillMove || working) { m.stillSince = now; }
    if (working) { return 'work'; }
    if (dt > 0 && went / dt >= A.runSpeed) { return 'run'; }
    if (now - m.stillSince >= A.stillAfter) { return 'still'; }
    return '';
  }

  function fireTick() {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    for (var i = 0; i < online.length; i++) {
      var who = online[i];
      try {
        var before = read(who);
        if (!before) { continue; }
        var at = whereNow(who);
        var moved = fireMoved(before.fire, fireHere(who, at).away);
        // Into another square or cell: the HUD needs the fires around it.
        var square = fireSquareKey(who, at) !== fireSquareOf[who];
        // Moving, working or standing still: settled in the old band first.
        var band = movedBand(who, before, at);
        var banded = band !== activityBand(who, before);
        // Into a tent or out of one (NEEDS.tent).
        var tent = tentHere(who, at);
        var tented = tent !== !!before.tent;
        if (!moved && !square && !banded && !tented) { continue; }
        var n = settle(who);
        if (banded) { movedOf[who].band = band; }
        if (tented) { moveTo(who, n, n.place, n.sky, tent); }
        if (measureFire(who, n, at)) { boilSay(who, n); }
        else if (square || banded || tented) { write(who, n); }
      } catch (e) {
        // A refused write has said itself in write() (#5999).
        if (!(e && e.notSaved)) { nlog('the fire measure for ' + who + ' failed:', e); }
      }
    }
  }

  /*
    ===================== THE FOUR BARS ON SCREEN, AND WHY THEY ARE HERE =====

    Patrick, 22 September: "There is no indicator for the hunger food or
    exhasution on screen", and then "the temp stuff should also have a hud
    element".

    He is right and a meter nobody can see is only a punishment: you start
    missing swings and nothing on the screen says why.

    IT BUILDS ITSELF AND NEEDS NO SHIP. This is an updateOwner script, so it
    travels with the gamemode: deploying the server puts the HUD on everybody
    without a launcher release or a new overlay file. It creates its own
    element in the overlay document and calls into no page, so a client whose
    overlay predates this still draws it.

    EDGE TRIGGERED ON A SIGNATURE, not on the raw value. updateOwner runs
    EVERY FRAME (see the note over SWING_PROPERTY), and these numbers move
    continuously, so a naive script would rebuild the HTML sixty times a
    second forever. The signature is the ROUNDED numbers and the bands, so it
    changes about once a minute and costs one string compare the rest of the
    time.

    QUIET WHEN THERE IS NOTHING TO SAY. A bar that is fine is dimmed almost to
    nothing; the HUD only draws attention when something is actually wrong.
    Four bars shouting all the time is four bars nobody reads.
  */
  /*
    THE HTML IS BUILT HERE, NOT IN THE BROWSER, and that is the important
    choice in this function.

    An updateOwner script is JavaScript that runs on the client, so it can do
    the work itself and hand the overlay one finished string. The first
    version built the markup inside a string inside a string, four levels of
    quoting deep, which is unreadable and is exactly where this kind of code
    breaks silently. Now there is one level and JSON.stringify does all of it.

    THE ICONS ARE INLINE SVG for the same reason the HUD builds its own
    element: no file has to be shipped, no path has to resolve, and a client
    that has never seen this before draws it correctly the first time.
  */
  function hudScript() {
    /*
      BIGGER, SOLID, AND ON A BACKING, because the first version could not be
      read.

      Patrick, 23 September, looking at it in a night scene: "the indicators
      are too small and hard to see with the color they are", "that's all
      trasparent", "the water drop icon for water its like purple and not
      blue".

      Three separate mistakes, all mine. The text was 12px with 96px bars. The
      healthy state was drawn at 0.38 opacity, which is almost nothing over a
      dark scene and is where the washed out colours came from: a blue at a
      third opacity over near black is not blue any more. And there was no
      backing at all, so every colour was fighting whatever happened to be
      behind it.

      So: half again the size, a dark panel behind it, and opacity that never
      goes below readable. Quiet is done with COLOUR now, not by fading the
      whole row out, which was the thing that made it unreadable.

      AND HALF AGAIN ON TOP OF THAT. Patrick, looking at the 15px version on
      his own screen, 23 September: "The indicator area is still to small it
      all needs to be like 1.5x the current size". So every measurement in
      here is the 15px one multiplied by 1.5 and rounded: text 22px, bars
      198x16, icons 28px, and the padding and gaps to match. The anchor stays
      where it is, because the panel grows up and to the right from the bottom
      left corner and moving it would only push it into the compass.

      ONE STRIP UNDER THE BARS, SIZED BY THE HUD (#2247). Djinn on dev,
      26 September: "The survival UI box blocks the magicka bar. It needs to
      be resized and moved." It did: four rows of 22px, about 514 by 193
      pixels at 1920x1080 from the bottom left corner, and the bars people
      see sit right there. Measured on 11 Oct from the collection's own
      files, not guessed:

        TrueHUD's player widget is on and hides the game's own three bars
        (Data\MCM\Config\TrueHUD\settings.ini: bEnablePlayerWidget 1,
        bPlayerWidgetHideVanillaBars 1, not combined, bar width 245). Its
        movie is 1280x720 (TrueHUD.swf's header), shown whole and centred
        (BSScaleformManager's default, kShowAll), and TrueHUD places each bar
        at that stage size times the setting (PlayerWidget.cpp LoadConfig,
        TrueHUD_PlayerWidget.as): magicka from x 84.5 to 329.5 centred on
        y 676.8, health centred on x 640, stamina ending at x 1195.5, all at
        y 676.8, and the enchantment charge meter centred on 640, 698.4. A
        bar's frame is 18 high and its flash 19.2 (LargeBarFrame and
        LargeBarOutlineFlashTexture in TrueHUD_Assets0.swf), so nothing of
        the three reaches below y 686.4, and the charge meter starts right
        of x 570.

        SkyHUD's hudmenu (SkyHUD.bsa, meters locked at the game's places,
        skyhud.txt) puts the game's own bars higher, between y 610 and 640
        (magicka x 118 to 411), with nothing of the HUD below 640 on the
        left. Those are what show if TrueHUD's widget is ever off.

      So the bars are one strip of four in the band below all of that: the
      stage's y 698 to 719, from x 10 to 570, which is clear of every bar
      either mod draws and of the charge meter. And every size is in the
      HUD's own pixels, --ts, which is the screen's height over 720 or its
      width over 1280, whichever is smaller (that is what kShowAll does), so
      the strip keeps the same place against the bars at 1280x720, 1080p,
      1440p, 4K, 16:10 and ultrawide. The row's words stay (Hunger, Thirst,
      Rest, Temp) at 12 of the HUD's pixels, the approved drawing's size and
      never under 12 on a screen, 18px at 1080p and 24px at 1440p. The drawing
      is 640 wide, which would run under the charge meter, so the gaps and the
      room for each reading are what those words take and no more. tests\test-hud.js works the strip out at each of those screens
      against the measured bars.
    */
    var HUD_PX = 'min(0.078125vw,0.1388889vh)';
    var CSS = '--ts:' + HUD_PX + ';' +
              'position:fixed;left:calc(50vw - 630 * var(--ts));bottom:calc(50vh - 359 * var(--ts));' +
              'width:calc(560 * var(--ts));height:calc(21 * var(--ts));box-sizing:border-box;' +
              'display:flex;align-items:center;white-space:nowrap;z-index:2147483500;' +
              'pointer-events:none;font-family:Georgia,serif;font-size:calc(12 * var(--ts));' +
              'line-height:1;color:#efe4cc;' +
              'background:rgba(12,10,8,.62);border:calc(1 * var(--ts)) solid rgba(0,0,0,.65);' +
              'border-radius:calc(4 * var(--ts));padding:0 calc(2 * var(--ts));' +
              'text-shadow:0 1px 3px rgba(0,0,0,.95)';
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || typeof v !== "object") { return; }',
      '    var st = ctx.state;',
      '    if (!st) { return; }',
      /*
        THE LOOK, HANDED TO THE FRONT PLUGIN (#1382, #3153): drunk, high,
        hangover, withdrawal or nothing (lookNow), and the plugin draws the
        screen effect for it. Edge triggered, and only marked as handed over
        once the plugin's hook is there to take it, so a hook that loads after
        this script first runs still gets told.
      */
      '    var look = v.creating ? "" : String(v.look || "");',
      '    if (st.thornswoodLook !== look && typeof globalThis !== "undefined" && globalThis.thornswoodLook) {',
      '      globalThis.thornswoodLook(look);',
      '      st.thornswoodLook = look;',
      '    }',
      /*
        IN CREATION THE BARS COME OFF, once, and stay off. settle() writes
        creating while the chargen stage is appearance or choosing. The
        signature is a word nothing else produces, so the first reading after
        the home is picked is different from it and draws the bars again.
      */
      '    if (v.creating) {',
      '      if (st.thornswoodHud === "creating") { return; }',
      '      st.thornswoodHud = "creating";',
      '      try { ctx.sp.browser.executeJavaScript("(function(){try{var d=document.getElementById(\'ts-hud\');if(d&&d.parentNode){d.parentNode.removeChild(d);}}catch(e){}})();"); } catch (e) { }',
      '      return;',
      '    }',
      /*
        WHICH PAGE THE BARS ARE ON (#10721), from the front plugin: 0 while no
        page is up for the world, and a new number for each one that is. It is
        in the signature, so what was drawn on a page that has gone is not
        taken for drawn on this one. See thornswoodHudPage in
        thornswood-front.js.
      */
      '    var page = globalThis.thornswoodHudPage;',
      '    if (page === 0) { return; }',
      // Rounded, because the raw numbers move every frame and the screen does
      // not. This is the whole of what stops a per-frame redraw.
      '    var food = Math.round(Number(v.food));',
      '    var drink = Math.round(Number(v.drink));',
      '    var rest = Math.round(Number(v.rest));',
      /*
        THE READING NOW, NOT AT THE LAST WRITE (#6479). The server stamps
        every record with the target the reading is moving toward and its
        half lives (heading), and this runs the same curve on from the
        server's reading, a frame at a time, so the number climbs at a fire
        and falls in the snow while you stand there instead of jumping at
        the next write.

        AND THE FIRE IS MEASURED HERE, EVERY FRAME (Patrick, 7 December:
        "fully live instead of every second"). A record near a fire carries
        the fires around you and the target at every step of distance from
        one (fireCurve); the target here is that curve at how far the
        nearest fire is from where the game draws you this frame, in
        between its steps, and the far end of it with none in reach.
      */
      '    var temp = Number(v.temp);',
      '    var now = Date.now();',
      '    if (st.thornswoodTempAt !== v.at || st.thornswoodTempFrom !== temp) {',
      '      st.thornswoodTempAt = v.at; st.thornswoodTempFrom = temp;',
      '      st.thornswoodTempLive = temp; st.thornswoodTempSince = now;',
      '    }',
      '    var to = Number(v.tempTo);',
      '    var near = v.tempNear, fires = v.tempFires;',
      '    if (Array.isArray(near) && near.length > 1 && Array.isArray(fires) && fires.length) {',
      '      var away = -1;',
      '      try {',
      '        var px = ctx.refr.getPositionX(), py = ctx.refr.getPositionY(), pz = ctx.refr.getPositionZ();',
      '        for (var fi = 0; fi < fires.length; fi++) {',
      '          var f = fires[fi], dx = f[0] - px, dy = f[1] - py, dz = f[2] - pz;',
      '          var dd = Math.sqrt(dx * dx + dy * dy + dz * dz);',
      '          if (away < 0 || dd < away) { away = dd; }',
      '        }',
      '      } catch (e) { away = -2; }',
      '      if (away > -2) {',
      '        var at = (away < 0 || !(v.tempStep > 0)) ? near.length - 1 : away / v.tempStep;',
      '        if (!(at < near.length - 1)) { to = Number(near[near.length - 1]); }',
      '        else { var lo = Math.floor(at); to = Number(near[lo]) + (Number(near[lo + 1]) - Number(near[lo])) * (at - lo); }',
      '      }',
      '    }',
      '    var live = Number(st.thornswoodTempLive);',
      '    var since = Math.max(0, now - (st.thornswoodTempSince || now));',
      '    st.thornswoodTempSince = now;',
      '    if (isFinite(live) && isFinite(to)) {',
      '      var half = Number(to > live ? v.tempWarm : v.tempCool);',
      '      if (half > 0) { live = to + (live - to) * Math.pow(0.5, since / half); }',
      '      st.thornswoodTempLive = live;',
      '      temp = live;',
      '    }',
      '    temp = Math.round(temp);',
      '    if (!isFinite(food) || !isFinite(drink) || !isFinite(rest)) { return; }',
      '    if (!isFinite(temp)) { temp = 50; }',
      /*
        DRUNK AND HIGH ARE IN THE SIGNATURE (#3143), so the icon comes and
        goes the moment either does, even when no meter moved.
      */
      '    var drunk = !!v.drunk;',
      '    var high = !!v.drugged;',
      '    var hangover = Number(v.hangoverUntil) > Date.now();',
      '    var withdrawal = Number(v.withdrawalUntil) > Date.now();',
      '    var paused = !!v.survivalPaused;',
      '    var sig = page + "|" + (paused ? "paused|" : "") + food + "|" + drink + "|" + rest + "|" + (paused ? "" : temp) + "|" + (drunk ? "d" : "") + (high ? "h" : "") + (hangover ? "a" : "") + (withdrawal ? "w" : "");',
      '    if (st.thornswoodHud === sig) { return; }',
      '    st.thornswoodHud = sig;',
      '',
      /*
      FOUR SHAPES THAT CANNOT BE MISTAKEN FOR EACH OTHER, which the first set
      could.

      Patrick: "why is temp a water drop and the food icon seems weird too".
      He was looking at a real bug. The old flame was
      "M10 18a5 5 0 0 0 5-5c0-4-5-11-5-11S5 9 5 13a5 5 0 0 0 5 5z" and the old
      droplet was "M10 2C10 2 4 9 4 12.5A6 6 0 0 0 16 12.5C16 9 10 2 10 2z":
      the same teardrop, one of them upside down. At fourteen pixels they were
      indistinguishable, so Temp genuinely did look like a second water drop.
      The drumstick was three disconnected strokes and read as nothing at all.

      An apple, a droplet, a crescent and a THERMOMETER now: four outlines
      with different silhouettes, which is the only property that matters at
      this size. The thermometer is also the right picture for a reading that
      goes both ways, where a flame could only ever mean hot.
    */
    '    var ICON = {',
      '      food: "M10 7c3.2 0 5.2 2.4 5.2 5.6 0 3.2-2.3 5.9-5.2 5.9s-5.2-2.7-5.2-5.9C4.8 9.4 6.8 7 10 7z M10 7V3.6 M10 4.6c1.6-1.4 3.2-1.4 4 -1.2 .2 1.4-.6 2.8-2.2 3.2",',
      '      drink: "M10 2.4c0 0-5.6 6.6-5.6 10A5.6 5.6 0 0 0 15.6 12.4C15.6 9 10 2.4 10 2.4z",',
      '      rest: "M15.2 12.9A6.4 6.4 0 1 1 7.4 5.1a5.3 5.3 0 0 0 7.8 7.8z",',
      '      temp: "M8.2 11.8V4.6a1.8 1.8 0 0 1 3.6 0v7.2a3.4 3.4 0 1 1-3.6 0z M10 7.4v5.4"',
      '    };',
      '',
      /*
        One row. The readout is given rather than worked out, because Temp's
        is a plain number and the other three are percentages.

        Nothing is dimmed below 0.85. Quiet is done with colour: a healthy bar
        is its own calm colour and a failing one turns red, which reads at a
        glance without making the whole row disappear.
      */
      // A size in the HUD's own pixels; see the note over CSS.
      '    function u(n) { return "calc(" + n + " * var(--ts))"; }',
      // Each word's own width, so the strip is 560 of the HUD's pixels every time.
      '    var LABEL_W = { food: 42, drink: 34, rest: 25, temp: 32 };',
      '    function row(kind, label, fill, col, readout) {',
      '      var pct = Math.max(0, Math.min(100, Math.round(fill)));',
      '      var svg = \'<svg viewBox="0 0 20 20" fill="none" \' +',
      '        \'stroke="\' + col + \'" stroke-width="1.9" stroke-linecap="round" \' +',
      '        \'stroke-linejoin="round" style="width:\' + u(12) + \';height:\' + u(12) + \';flex:none;margin-right:\' + u(3) + \'">\' +',
      '        \'<path d="\' + ICON[kind] + \'"/></svg>\';',
      '      var name = \'<span style="display:inline-block;flex:none;width:\' + u(LABEL_W[kind]) + \';margin-right:\' + u(3) + \'">\' + label + \'</span>\';',
      '      var track = \'<span style="display:inline-block;flex:none;width:\' + u(36) + \';height:\' + u(5) + \';\' +',
      '        \'background:rgba(0,0,0,.72);border:\' + u(1) + \' solid rgba(255,255,255,.22);\' +',
      '        \'border-radius:\' + u(2) + \';box-sizing:border-box;overflow:hidden">\' +',
      '        \'<span style="display:block;height:100%;width:\' + pct + \'%;\' +',
      '        \'background:\' + col + \'"></span></span>\';',
      // Wide enough for the longest readout there is, "Freezing 100", so the
      // strip does not change width every time the weather does.
      '      var num = \'<span style="display:inline-block;flex:none;width:\' + u(kind === "temp" ? 72 : 32) + \';margin-left:\' + u(4) + \';\' +',
      '        \'color:\' + col + \';font-variant-numeric:tabular-nums">\' + (paused ? "\u2014" : readout) + \'</span>\';',
      '      return \'<div style="display:flex;align-items:center;flex:none;margin:0 \' + u(2.5) + \'">\' +',
      '             svg + name + track + num + \'</div>\';',
      '    }',
      '',
      /*
        A meter's colour by how bad it is. Its own colour while it is fine,
        amber once it matters, red once it is serious. This is what replaced
        fading the row out.
      */
      '    function tone(v, good) {',
      '      return v >= 50 ? good : (v >= 25 ? "#e0a040" : "#e0645a");',
      '    }',
      '',
      /*
        TEMPERATURE IS A NUMBER AND A COLOUR, NOT A PERCENTAGE.

        Patrick: "heat shouldnt be a percentage to it should be a number plus
        a color to reflect hot, cold, cmoftroable, anbd the ionbetweens", and
        "instead of heat it should say Temp".

        A percentage was the wrong shape twice over: it said 20% for freezing
        AND 20% for overheating, which are opposite states, and a percentage
        of what was never answerable. So the reading is the meter itself, 0 is
        frozen and 100 is baking, the bar fills left to right across that
        range, and the colour carries the meaning: blue cold, green
        comfortable, orange warm, red hot, with a step either side of comfort
        for the in betweens.
      */
      '    function tempTone(v) {',
      '      if (v < 15) { return "#5ab4ff"; }',
      '      if (v < 30) { return "#7fc7e8"; }',
      '      if (v < 42) { return "#a9d6c2"; }',
      '      if (v <= 58) { return "#8fb85e"; }',
      '      if (v <= 70) { return "#d8c15e"; }',
      '      if (v <= 85) { return "#e0a040"; }',
      '      return "#e0645a";',
      '    }',
      '    function tempWord(v) {',
      '      if (v < 15) { return "Freezing"; }',
      '      if (v < 30) { return "Cold"; }',
      '      if (v < 42) { return "Chilly"; }',
      '      if (v <= 58) { return "Fine"; }',
      '      if (v <= 70) { return "Warm"; }',
      '      if (v <= 85) { return "Hot"; }',
      '      return "Burning";',
      '    }',
      '',
      '    var html = row("food", "Hunger", food, tone(food, "#d8b43a"), food + "%") +',
      '               row("drink", "Thirst", drink, tone(drink, "#4fa8e0"), drink + "%") +',
      '               row("rest", "Rest", rest, tone(rest, "#8fb85e"), rest + "%");',
      /*
        PAUSED, the approved drawing's: the three rows stay where they were,
        gray and with no reading, and the word stands where Temp does.
      */
      '    html = paused',
      '      ? \'<div style="display:flex;align-items:center;filter:grayscale(1);opacity:.8">\' + html + \'</div>\' +',
      '        \'<div style="margin:0 \' + u(6) + \';color:#e9d19b;letter-spacing:.08em">Paused</div>\'',
      '      : html + row("temp", "Temp", temp, tempTone(temp), tempWord(temp) + " " + temp);',
      '',
      /*
        DRUNK AND HIGH, AN ICON EACH, ONLY WHILE IT APPLIES (#3143).

        Patrick, 22 October, on his report page: "An icon that shows only
        while drunk or high", not a fifth bar. Drunk is the server's own
        answer (NEEDS.ale.drunkFrom, the third ale until a sleep or the 45
        minutes), and high is a drug's window being open (NEEDS.drug, the
        10 minutes skooma or any of the six drugs holds the rest drain at
        zero). Both ride on the needs record, so nothing is worked out here.

        A tankard for drunk and a four point star for high, in their own
        small panel sitting on the strip's left end. It has to sit there:
        the strip's 560 pixels are all used by the four rows (S3d), and the
        corner above the strip's left end, x 10 to 49 and y 679 to 697 of
        the HUD's pixels with both icons up, is left of TrueHUD's magicka
        bar (from x 64.5) and below SkyHUD's (to y 640), so it covers none
        of them. tests\test-hud.js works that out at every screen it knows.
        It is a child of the strip, so taking the strip off in creation takes
        it off too.
      */
      '    var MARK = {',
      '      drunk: "M5 7h8v8.6a1.6 1.6 0 0 1-1.6 1.6H6.6A1.6 1.6 0 0 1 5 15.6z M13 9h1.8a1.8 1.8 0 0 1 1.8 1.8v1.6a1.8 1.8 0 0 1-1.8 1.8H13 M4.8 7c-.3-1.7 1.1-3 2.6-2.6.7-1.3 2.8-1.5 3.6-.3 1.4-.4 2.7.7 2.4 2.9",',
      '      high: "M10 2.6l1.8 5.6 5.6 1.8-5.6 1.8L10 17.4l-1.8-5.6L2.6 10l5.6-1.8z",',
      '      hangover: "M10 3.2a6.8 6.8 0 1 0 0 13.6 M10 3.2a6.8 6.8 0 0 1 0 13.6 M6.6 8.4h.01 M13.4 8.4h.01 M6.8 13.6q3.2-2.4 6.4 0 M3 2.6l2.4 2.4",',
      '      withdrawal: "M4 10h3l1.6-4 2.8 8 1.6-4H16 M3 16.4h14",',
      '    };',
      '    var marks = [];',
      '    if (drunk) { marks.push(["drunk", "#e3b04b"]); }',
      '    if (high) { marks.push(["high", "#c58cf0"]); }',
      '    if (hangover) { marks.push(["hangover", "#c9b27a"]); }',
      '    if (withdrawal) { marks.push(["withdrawal", "#d07a8a"]); }',
      '    if (marks.length) {',
      '      var icons = "";',
      '      for (var m = 0; m < marks.length; m++) {',
      '        icons += \'<svg viewBox="0 0 20 20" fill="none" stroke="\' + marks[m][1] + \'" stroke-width="1.9" \' +',
      '          \'stroke-linecap="round" stroke-linejoin="round" style="width:\' + u(14) + \';height:\' + u(14) + \';flex:none;margin-left:\' + u(m ? 3 : 0) + \'">\' +',
      '          \'<path d="\' + MARK[marks[m][0]] + \'"/></svg>\';',
      '      }',
      '      html += \'<div id="ts-hud-marks" style="position:absolute;left:\' + u(-1) + \';bottom:calc(100% + 2 * var(--ts));\' +',
      '        \'width:\' + u(8 + marks.length * 14 + (marks.length - 1) * 3) + \';height:\' + u(18) + \';box-sizing:border-box;\' +',
      '        \'display:flex;align-items:center;padding:0 \' + u(3) + \';background:rgba(12,10,8,.62);\' +',
      '        \'border:\' + u(1) + \' solid rgba(0,0,0,.65);border-radius:\' + u(4) + \'">\' + icons + \'</div>\';',
      '    }',
      '',
      '    var src = "(function(){try{" +',
      '      "var d=document.getElementById(\'ts-hud\');" +',
      '      "if(!d){d=document.createElement(\'div\');d.id=\'ts-hud\';" +',
      '      "d.style.cssText=" + ' + JSON.stringify(JSON.stringify(CSS)) + ' + ";" +',
      '      "document.body.appendChild(d);}" +',
      '      "d.innerHTML=" + JSON.stringify(html) + ";" +',
      '      "}catch(e){}})();";',
      '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { }',
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  /*
    =============== FIRE SPREADING FROM PERSON TO PERSON ====================

    Patrick, 23 September: "when people catch fire it should be able to spread
    to other people if they ade close enough".

    NEITHER END CAN DO THIS ALONE. The client knows it is standing in a fire
    and can set itself alight; it cannot see where anybody else is standing,
    because SkyMP's other people are actors it has no roster for. The server
    knows exactly where everybody is and cannot see a fire at all. So the
    client says "I am burning" over the chat socket, this finds the neighbours,
    and the property below tells their clients to catch.

    THE PROPERTY IS THE ONLY WAY TO REACH A CLIENT. There is no message type
    for "you are on fire", the same way there is none for "your pick broke",
    and an updateOwner script is the one channel that ships with the gamemode
    and needs no launcher release.
  */
  var BURN_PROPERTY = 'thornswoodBurn';
  var BURN_VISUAL_PROPERTY = 'thornswoodBurnVisual';
  // Saved actor properties from an earlier process are not a current fire.
  // The script and each report share this gamemode registration's token.
  var burnEpoch = String(Date.now()) + ':' + String(Math.random());
  var burnSequence = 0;
  var burning = {};        // actorId -> when they last said they were alight
  var burnIdentities = {}; // actorId -> profile, current runtime and life
  var burnStarts = {};     // actual start, independent of whether needs saved
  /*
    WHO A FIRE HAS ALREADY BEEN THROUGH (#6722). Each person alight carries
    the list of people their fire came through: empty for a fire of their own
    (the coals), the giver's list and the giver for one caught from somebody.
    A fire is never caught by anybody on its own list. Before this a fire
    caught from a neighbour was caught back by them once their own had gone
    out, and back again, so two or three people standing together at a fire
    kept setting each other alight, 7 health a second, until they died. The
    list only grows along a chain, so every chain ends, and walking into the
    coals again is a new fire with an empty list.
  */
  var burnFrom = {};       // actorId -> the ids this person's fire came through
  var burnCaught = {};     // actorId -> { from: list, at } of a catch not yet reported

  function burnIdentity(actorId, savedOnly) {
    try {
      var state = mp.getNpcAIState(actorId);
      var runtime = mp.getActorRuntimeIdentity(actorId);
      if (!state || state.isConnected !== true || state.isDead || state.isDisabled ||
          !(state.profileId > 0) || !Number.isSafeInteger(state.lifeGeneration) || state.lifeGeneration < 0 ||
          typeof runtime !== 'string' || !/^[1-9][0-9]{0,19}$/.test(runtime)) { return ''; }
      return JSON.stringify([state.profileId, runtime, state.lifeGeneration]);
    } catch (e) {
      if (savedOnly) { throw e; }
      nlog('could not read the burning actor identity:', e);
      return '';
    }
  }

  function publishBurnVisual(actorId, on) {
    try {
      mp.set(actorId, BURN_VISUAL_PROPERTY, { on: on, epoch: burnEpoch, seq: ++burnSequence });
    } catch (e) { nlog('could not publish the fire visual for', actorId, e); }
  }

  function clearBurning(actorId) {
    var hadFire = Object.prototype.hasOwnProperty.call(burning, actorId);
    var online = onlineNow(actorId);
    // Bank heat only for the original actor. An offline character keeps the
    // saved reading, and their next settle is an arrival.
    var bankHeat = hadFire && online && burningUntil(actorId) > 0;
    try {
      if (bankHeat) { settle(actorId); }
    } finally {
      // Closing the fire is independent of saving this temperature sample.
      if (hadFire && !online) { delete here[actorId]; }
      delete burning[actorId];
      delete burnIdentities[actorId];
      delete burnStarts[actorId];
      delete burnFrom[actorId];
      publishBurnVisual(actorId, false);
    }
    if (bankHeat) { pushEffects(actorId); }
  }

  /*
    WHO THE SERVER CAN SHOW IS BURNING (#4722). /burn 1 is the client saying
    it is alight, and anybody can type it: it used to set the sender burning
    on the server, which set everybody standing near them alight every beat
    while it was said, with nothing burning the sender at all. A fire starts
    one of two ways and the server sees both: standing in a flame's coals,
    which fireHere measures from where the server has them, and catching it
    from somebody, which catchFire below hands out. So a report is believed
    while either is so: in the coals now, or measured there within three of
    the burn's beats (the same time a fire is let go without a report, which
    covers the client's report coming a beat after the step out of the
    coals), or inside a catch the server gave them. Any other report is not
    a fire, and changes nothing: no warmth, no burn timed on the body, and
    nobody caught from it. The refusal is logged once a minute a person.
  */
  var caughtUntil = {};      // actorId -> when the last catch the server gave runs out
  var burnRefusedSaid = {};  // actorId -> when a refused report was last logged

  function burnShown(actorId) {
    var now = Date.now();
    if (fireHere(actorId).coals) { return true; }
    if (now - (coalsAt[actorId] || 0) <= NEEDS.burn.every * 3) { return true; }
    return (caughtUntil[actorId] || 0) >= now;
  }

  /* A /burn line from the client: answers whether it was taken. */
  function reportBurning(actorId, on) {
    if (!on) { setBurning(actorId, false); return true; }
    if (!burnShown(actorId)) {
      var now = Date.now();
      if (now - (burnRefusedSaid[actorId] || 0) >= 60000) {
        burnRefusedSaid[actorId] = now;
        nlog('a /burn 1 from', Number(actorId).toString(16),
             'is not a fire the server can see: no flame\'s coals where it has them and no catch, so it is not taken');
      }
      return false;
    }
    setBurning(actorId, true);
    return true;
  }

  /** Mark somebody burning or not, once the server has decided they are. */
  function setBurning(actorId, on) {
    var identity = on ? burnIdentity(actorId) : '';
    if (on && identity) {
      var wasBurning = burningUntil(actorId, false, identity) > Date.now();
      // A new fire cannot warm the time before the report. A heartbeat also
      // banks the old interval before extending its deadline.
      try { settle(actorId); }
      catch (eBank) {
        // A refused bank (#5999) is said by write() and changes nothing
        // here: burnStarts, set below, is what keeps the fire off the time
        // before it, and the next settle that saves charges that time at
        // the old place. Anything else is not a refusal and goes up.
        if (!(eBank && eBank.notSaved)) { throw eBank; }
      }
      if (!wasBurning) {
        burnStarts[actorId] = Date.now();
        // Caught from somebody, the report after the catch: that fire's
        // list. Anything else is a fire of their own.
        var got = burnCaught[actorId];
        burnFrom[actorId] = (got && Date.now() - got.at <= NEEDS.burn.every * 3) ? got.from : [];
      }
      delete burnCaught[actorId];
      burning[actorId] = Date.now();
      burnIdentities[actorId] = identity;
      publishBurnVisual(actorId, true);
      if (!wasBurning) { pushEffects(actorId); }
    } else { clearBurning(actorId); }
  }

  /** Tell one person's client to catch fire for a while. */
  function catchFire(actorId, ms, why, from) {
    if (from) { burnCaught[actorId] = { from: from, at: Date.now() }; }
    // The catch is the server's own, so the reports it brings are believed
    // until it runs out, with one beat for the last of them to arrive.
    caughtUntil[actorId] = Math.max(caughtUntil[actorId] || 0,
                                    Date.now() + (Number(ms) || NEEDS.burn.catches) + NEEDS.burn.every);
    try {
      mp.set(actorId, BURN_PROPERTY, {
        ms: Number(ms) || NEEDS.burn.catches,
        why: String(why || ''),
        at: Date.now()
      });
    } catch (e) { /* somebody without the property still has the fire itself */ }
  }

  function burnTick() {
    var now = Date.now();
    var alight = [];
    for (var id in burning) {
      if (!Object.prototype.hasOwnProperty.call(burning, id)) { continue; }
      // A client that stops reporting has gone, crashed or stopped burning
      // without saying so. Three server beats without a report lets go.
      if (now - burning[id] > NEEDS.burn.every * 3 || burnIdentity(Number(id)) !== burnIdentities[id]) {
        clearBurning(Number(id)); continue;
      }
      alight.push(Number(id));
    }
    if (!alight.length) { return; }

    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    if (online.length < 2) { return; }

    var reach = NEEDS.burn.spread * NEEDS.burn.spread;
    for (var i = 0; i < alight.length; i++) {
      var who = alight[i];
      var herePos = null, hereCell = '';
      try {
        herePos = mp.get(who, 'pos');
        hereCell = String(mp.get(who, 'worldOrCellDesc') || '');
      } catch (e) { continue; }
      if (!herePos) { continue; }
      var came = burnFrom[who] || [];
      for (var j = 0; j < online.length; j++) {
        var them = online[j];
        if (them === who) { continue; }
        // Already alight, so there is nothing to catch.
        if (burning[them]) { continue; }
        // This fire already came through them (#6722).
        if (came.indexOf(them) !== -1) { continue; }
        try {
          if (String(mp.get(them, 'worldOrCellDesc') || '') !== hereCell) { continue; }
          var p = mp.get(them, 'pos');
          if (!p) { continue; }
          var dx = p[0] - herePos[0], dy = p[1] - herePos[1], dz = p[2] - herePos[2];
          if ((dx * dx + dy * dy + dz * dz) > reach) { continue; }
        } catch (e) { continue; }
        catchFire(them, NEEDS.burn.catches, 'caught', came.concat([who]));
        nlog('fire spread from', who.toString(16), 'to', them.toString(16));
      }
    }
  }

  /*
    What a client does when it is told it caught fire.

    updateOwner runs EVERY FRAME (see the note over SWING_PROPERTY in this
    file), so this is edge triggered on the stamp like every other one: the
    same value twice is the same frame twice and does nothing.

    It calls into the plugin rather than doing the burning itself, because the
    plugin already owns the shader and the damage for standing in a fire and
    two things setting somebody alight independently would fight over turning
    it off. A client with no plugin still gets the corner message.
  */
  function burnScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || !v.at) { return; }',
      '    var st = ctx.state;',
      '    if (!st) { return; }',
      '    if (st.thornswoodBurnAt === v.at) { return; }',
      '    st.thornswoodBurnAt = v.at;',
      '    var ms = Number(v.ms) || 5000;',
      '    try {',
      '      if (typeof globalThis !== "undefined" && globalThis.thornswoodCatchFire) {',
      '        globalThis.thornswoodCatchFire(ms);',
      '      }',
      '    } catch (e) { }',
      '    try { ctx.sp.Debug.notification("You have caught fire."); } catch (e) { }',
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  // This is only the observer's shader. The existing owner script/plugin
  // continues to own ignition, damage and the report that drives spreading.
  function burnVisualScript() {
    return [
      '(function(){',
      '  var st = ctx.state;',
      '  if (!st) { return; }',
      '  try {',
      '    var a = ctx.sp.Actor.from(ctx.refr);',
      '    if (!a) { return; }',
      '    var v = ctx.value, now = Date.now();',
      '    var current = v && v.epoch === ' + JSON.stringify(burnEpoch) + ' && v.on === true && Number.isSafeInteger(v.seq);',
      '    if (current && (st.thornswoodBurnVisualEpoch !== v.epoch || st.thornswoodBurnVisualSeq !== v.seq)) {',
      '      if (st.thornswoodBurnVisualEpoch !== v.epoch) { st.thornswoodBurnVisualHidden = true; }',
      '      st.thornswoodBurnVisualEpoch = v.epoch;',
      '      st.thornswoodBurnVisualSeq = v.seq;',
      '      st.thornswoodBurnVisualUntil = now + ' + (NEEDS.burn.every * 3) + ';',
      '    }',
      '    if (!current || ctx.get("isDead") || now >= (st.thornswoodBurnVisualUntil || 0)) {',
      '      if (st.thornswoodBurnVisualShown) {',
      '        var ended = ctx.sp.EffectShader.from(ctx.sp.Game.getFormEx(0x1b212));',
      '        if (ended) { ended.stop(a); }',
      '        st.thornswoodBurnVisualShown = false;',
      '      }',
      '      return;',
      '    }',
      '    if (!a.is3DLoaded()) { st.thornswoodBurnVisualHidden = true; return; }',
      // Heartbeats extend receipt validity. They do not stack native Play calls.
      // Replace only when the finite shader lease ends or the body reloads.
      '    if (!st.thornswoodBurnVisualShown || st.thornswoodBurnVisualHidden || now >= (st.thornswoodBurnShaderUntil || 0)) {',
      '      var shader = ctx.sp.EffectShader.from(ctx.sp.Game.getFormEx(0x1b212));',
      '      if (!shader) { return; }',
      '      if (st.thornswoodBurnVisualShown) { shader.stop(a); }',
      '      shader.play(a, ' + (NEEDS.burn.every * 3 / 1000) + ');',
      '      st.thornswoodBurnVisualShown = true;',
      '      st.thornswoodBurnVisualHidden = false;',
      '      st.thornswoodBurnShaderUntil = now + ' + (NEEDS.burn.every * 3) + ';',
      '    }',
      '  } catch (e) {',
      '    if (!st.thornswoodBurnVisualError) {',
      '      st.thornswoodBurnVisualError = true;',
      '      ctx.sp.printConsole("[Thornswood] remote fire visual failed: " + String(e));',
      '    }',
      '  }',
      '})();'
    ].join('\n');
  }

  mp.makeProperty(BURN_VISUAL_PROPERTY, {
    isVisibleByOwner: false,
    isVisibleByNeighbors: true,
    updateOwner: '',
    updateNeighbor: burnVisualScript()
  });

  try {
    mp.makeProperty(BURN_PROPERTY, {
      isVisibleByOwner: true,
      isVisibleByNeighbors: false,
      updateOwner: burnScript(),
      updateNeighbor: ''
    });
  } catch (e) {
    // Already made by a previous load. The script cannot be changed after the
    // fact, so a changed one needs a restart, which a deploy is.
  }

  if (g.__thornswoodBurnTimer) { try { clearInterval(g.__thornswoodBurnTimer); } catch (e) { } }
  g.__thornswoodBurnTimer = setInterval(guard('burnTick', burnTick), NEEDS.burn.every);

  try {
    mp.makeProperty(NEEDS_PROPERTY, {
      // Visible to the owner now, because the HUD is drawn from this. Still
      // nothing to a neighbour: how hungry somebody is is their business.
      isVisibleByOwner: true,
      isVisibleByNeighbors: false,
      updateOwner: hudScript(),
      updateNeighbor: ''
    });
  } catch (e) {
    // Already made by a previous load, which is what a hot reload looks like.
    // The script cannot be changed after the fact, so a changed HUD needs a
    // server restart, which a deploy is.
  }

  if (g.__thornswoodNeedsTimer) { try { clearInterval(g.__thornswoodNeedsTimer); } catch (e) { } }
  g.__thornswoodNeedsTimer = setInterval(guard('needsTick', tick), TICK_MS);

  if (g.__thornswoodFireTimer) { clearInterval(g.__thornswoodFireTimer); }
  g.__thornswoodFireTimer = setInterval(guard('fireTick', fireTick), NEEDS.fire.every);

  g.__thornswoodNeeds = {
    NEEDS: NEEDS, COST: COST, TEMP_COST: TEMP_COST, CRAFT_REST: CRAFT_REST,
    bandOf: bandOf, tempBand: tempBand, consumed: consumed, kindOf: foodKind, groupOf: foodGroup,
    consumeAnimation: consumeAnimation,
    // A swallow the engine saw, from mp.onEatItem (#3136).
    eaten: eaten,
    // Water at a well and over a cooking fire, from mp.onActivate (#1382).
    activatedWater: activatedWater, drankWater: drankWater,
    // The fire a hair dye steeps at (#2675).
    fireNear: fireNear, preservingHeat: preservingHeat,
    // The potion window (#1382), asked by mp.onEatItem before the engine applies it.
    potionScale: potionScale,
    // What the engine applies of a swallowed record: 0 for a food whose own
    // magic is taken away (#2682), else the potion window's scale.
    effectScale: effectScale, stripped: stripped, mealHelpOf: mealHelpOf,
    // How a cook comes out, and the records it can come out as (#2906).
    cookedAs: cookedAs, fineOf: fineOf, isFine: isFine, plainDishOf: plainDishOf, burntMeal: burntMeal,
    settle: settle, view: view, effects: effects,
    // Stage a needs snapshot; saving and delivery remain the caller's job.
    project: projectNeeds,
    // The bars as a line of text, for /needs (#2267).
    textView: textView,
    ate: ate, resting: resting, worked: worked, bard: bard,
    place: place, tooTiredToCraft: tooTiredToCraft, craftRefusal: craftRefusal,
    // An equipment change the engine stored, settled at once (#6479).
    dressed: dressed,
    setBurning: setBurning, reportBurning: reportBurning, burnShown: burnShown,
    fireHere: fireHere, catchFire: catchFire, clearBurning: clearBurning,
    fresh: fresh, clamp: clamp,
    // The bard the server sees playing (#1631).
    playing: playing, bardSeen: bardSeen,
    // The meters as last settled, without settling them again (#1383).
    read: read, setForTesting: setForTesting,
    // One pass of the minute tick, for the harnesses (#1382).
    tick: tick,
    fireTick: fireTick,
    // The hangover, for the physicker's remedy in the wounds panel (#1382).
    hungOver: hungOver, soberUp: soberUp, clearIntoxication: clearIntoxication,
    paused: function () { return SURVIVAL_PAUSED; }, setPaused: setPaused, pauseSaid: pauseSaid,
    ignoresNeeds: ignoresNeeds, godmodeChanged: godmodeChanged, refreshEffects: pushEffects,
    // What logging out now would do, in the Body page's words (#2246).
    awayWords: awayWords, page: page, bandCosts: function (meter, band) { return (meter === 'cold' ? TEMP_COST.cold : COST[meter])[band]; }
  };

  if (SURVIVAL_PAUSED) {
    nlog('ready: hunger, thirst and rest paused; temperature active');
  } else {
    nlog('ready: food empties in', Math.round(100 / NEEDS.drain.food) + 'h,',
         'drink in', Math.round(100 / NEEDS.drain.drink) + 'h,',
         'rest in', Math.round(100 / NEEDS.drain.rest) + 'h');
  }
})();
// ==== end thornswood needs ====

