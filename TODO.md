# Hexfire TODO List

Queue:

Next playtest balance considerations
    --added default tower - more money
    --towers increase from the start - less money
    --power ups are much more expensive - less money
    --sixagons were added - easier
    --burning crates added, and chests/vaults now appear later - easier
    --blackfyre spread rates increased from 0.2 to 0.3 - harder
    --fire abysses were added - harder
    --heroes throw more beneficial things onto the map - more money
    --added hexalon samples - more money
    --wave group 29 felt too easy last time, so see if that's still the case

Full hotkey pass (pause, resume, etc.)
    --hotkey overlay toggle window

Fix AI descriptions everywhere

Rewrite lore to be much more succinct

Mobile

Multiplayer:
Start the game at the same time, 30 seconds placement phase, can earn pause tokens in 10 second increments to use. the game is in multiplayer mode and confirm modals no longer puase the game. if a player gets disconnected it "freezes" the game, which makes it paused but unplayable. the player should be able to rejoin. there needs to be chat. they can both agree to freeze the game for a certain length of time or until they both agree to unfreeze it. turn this into a bracket tournament weekly. this might not work though because a single game takes of 7 hours to complete, so instead... maybe you play your wave group 30 starting state against other players just for wave group 30 (same seed) to see who lasts the longest.

Next playtest balancing:
    --at the end of the run, answer these questions
        --was money too easy or hard to come by?
        --did the player get through 3 of the specialties? ideally that should be the upper limit.
        --did meta and wave unlocks feel correct?
        --do we need to change vortex spawn rates?
    Notes:
        --vortex health felt too easy on wave group 18, and some of the earlier and later ones around that
        --too easy to get money to buy things, reduce all money, and maybe increase jet tower cost - DONE
        --vortexes got a lot harder on group 19 (this felt good and challenging!)
        --many shop items increase in cost now and the artifact trader has passes available, so see how this feels on next run
        --had all artifacts by wave group 27
        --even with the OP money and towers from this run, wave group 30 was still really hard and wrecked the health of all towers
            --this is probably a good thing since it makes tower durability power ups more important


Next playtest needs:
    --how do vortexes feel since resources have been nerfed
    --new specialty level
    --superchargers
    --new passes items
    --new rewards pools across the board
    --artifacts are less common slightly
    

Quests:
    --randomly appear on one of the 6 corners of the map
    --disappear at the end of each wave
    --open up one complete side of the map with a mini "playfield" like sonic spinball?
    --actual accepted quests stack up in quest log until completed
    --they each give a random specific quest:
        --extinguish 10 vortexes
        --collect 5 gifts of the grove
        --collect 10 temporary power ups
        --destroy 10 water tanks
        --clear first ring of hexes around all spawners at the same time
        --clear paths and grove of all fires for at least 1 second
        --flood two dungeon entrances in the same wave
        --protect three dig sites from taking any damage in the same wave group
        --destroy x burning vaults in the same wave
        --destroy a vortex when it's on an adjacent grove hex
        --complete a wave without any towers losing any HP (losing shield is fine)

Difficulty settings - harder difficulties:
    --increased spread rates
    --increased random spawn rates
    --increased fire health
    --increased fire damage
    --increased vortex spawn rates
    --increased vortex speeds

Reset meta progression and play through without any unlocks
    --does everything feel locked correctly and unlocking at the right time?
    --is the game harder/easier without things unlocked during a playthrough?


Achievements/Badges
--x fires extinguished for a single wave
--x number of waves complete with 0 grove damage taken
--x fires extinguished at one time (within 1 second) - let's add some crazy combos like monster kill, ultra kill, etc.
--x water tanks destroyed in a single wave
--x total map items collected in a single wave
--100% items collected per wave (no items left at the end and none destroyed by fire) - this can be kept track of like a streak
--0 fires currently burning on the map
--100% of unoccupied hexes currently burning (excluding occupied hexes)
--single tower used for an entire wave
--can you beat a wave without using any towers?
--no rotations for a whole run?
--water coverage on 100% of the map (via water power overlay)



Polish:
keyboard shortcuts (escape, enter, quick save, pause, resume, sidebar toggle, menu)
organize the settings screen better

    
if any of the end game bosses feel too easy, make their power be that they strike all 7 grove hexes every 1 second for 5 seconds every 20 seconds (on and off effect)
    -- also can have bosses that target specific player tower types, or rotate between striking one tower type, then another, etc.
    -- also can have bosses that spawn vortexes randomly on any path
    -- what about a boss that adds or removes time from the timer?


Future Ideas:

Power up that decreases vortex movement speed
Power up that increases water tank spawning
Power up (very rare) that makes all player and map items completely impervious to fire
Power Bombs! They're like dig sites except if they get to zero health they detonate and cover a large area of the map in fire instantly
Lightning towers that detect each other and can activate a beam of striking against the grove, must be extinguished and disabled which puts them into a cooldown mode
    --they power up one by one and communicate with each other via a lightning beam 
    --grove is only struck if all towers are fully charged and activated
    --once one activates, the next one starts charging
    --the more lightning towers on a map, the stronger the blast that hits the grove

Scenarios:
    -- blackfyre spawners on edges of the map progressing slowly inward


more shop items
-- mystery bundle containing a handful of random small rewards
-- mystery bundle that is more of a gamble, potentially containing nothing with a small chance of containing a strong item

Towers
Fire truck. Pathfinds towards burning fires and slowly moves towards the nearest one until it's extinguished, then pathfinds to the next, etc.
Sentry tower. auto rotates if it detects fires in range. not aeo, only hits one fire at a time. starts at range 1 and can upgrade both range and power. targets strongest fire in range.
Path tower. Can only be placed on path or grove, and targets all hexes on 1 individual path. power and number of bombs per path both upgradeable
Geyser tower. Charges up based on number of fires extinguished and blasts a super powerful AOE blast that destroys everything except blackfyre. Can change modes
    -- speed: lower number of fires needed, less powerful blast
    -- balance: medium number of fires needed, medium power blast
    -- power: high number of fires needed, high power blast
    -- upgrades: speed (number of fires needed for each blast threshold) and impact (aoe area)




HERO POWERS REFERENCE
(Boss-wave powers. Where noted, secondary is used while the listed meta unlock is still locked; power name stays the same.)

Sir Wickworthy — The Knight's Blessing (jet towers +25%)
Shylen — Fairydust (spread towers +25%)
Rashka — Seek Water (water item spawns +25%)
Jawn Jarly — Mirth (path fire spread −25%)
Starseed — Seed Sower (grove fire damage −25%)
Leelia — Twirling (rain towers +25%)
Rendwhisp — Flight (bomber towers +25%)
Hothymar — Suppression (suppression bombs 2× damage)
Finchly — Singing (spread resistance +25%; secondary if Spread Resistance locked: vortexes move 25% slower)
Gaelwynn — Safety (fire resistance +25%; secondary if Fire Resistance locked: vortex spawn chance −25%)
Lord Finstable — Windfall (Gifts of the Grove spawns +25%)
Ael — Muster (pulsing towers +25%)
Dornthyr — The Blessing of Stonekeep (permanent power-ups +10%)
Burlybear — Luck (rare spawns +50%)
Jazel — Bolster (perimeter towers +25%; secondary if Perimeter Tower locked: pulsing towers activate 25% faster)
Sprigget — Punch (charge towers +25%; secondary if Charge Tower locked: bomber towers activate 25% faster)
Shalinara — Favor (temp power-up spawns +25%)
Calistys — Sentry (sentinel towers attack 25% faster; secondary if Sentinel Tower locked: applied shield amounts 2×)
Mareveth — Wisdom (all XP collected is doubled)
Queen Ardent — Longevity (all temp power-ups last +10 seconds)
Frostwing — Fortune (all money collected on the map is doubled)
Grove Incarnate — The Ancient Blessing (throws a tree juice and one of each water item onto random unburned hexes every 60s; groups 22–29)

alternate hero power ideas:
--burning vault health halved
--a random shop item is 50% off this wave






LORE & ALLIANCES (22 total heroes and bosses)

HEROES

Sir Wickworthy - war council, Starseed's father
    Earnest, brave, impatient, somewhat dim
Lord Finstable - war council, Hexalon's greatest warrior
    Self-serious, no sense of humor, valiant
Queen Ardent - war council, queen of the water beings
    Terrifyingly beautiful, most beings tremble at her presence, beyond normal comprehension
Calistys - war council, Dornthyr's twin sister
    Calm, being of light, holy, righteous, wants good for all
Dornthyr - advisor to the war council, aloof and somewhat of a loner
    Jaded and introverted, keeps to himself, takes a lot to get him involved, usually requires his sister to pull him in
Ael - Dornthyr and Calistys' younger brother, scout
    Young, full of spirit, fearless, wanderer, desires to find Rendwhisp
Rendwhisp - Ael's flying mount, allows very few others to ride him
    Hot tempered and volatile, desires to be reunited with Ael

Jawn Jarley - advisor to the advisor of the war council, brother of Jest
    Ladies man, quick witted, interested in life's indulgences
Jazel - Jarley's youngest daughter, bard's guild member
    A savant, can blend in with the shadows and hide, loves observing secretly, extremely brave
Leelia - Jarley's eldest daughter, bard's guild member, Jazel's mentor and best friend
    Exotic, beautiful, full of spirit, wonderful older sister, loves her family including her corrupted brother

Starseed - childhood friends with Shylen and Finchly, ripped apart by war
    Rebellious, quick on her feet and with her words, tirelessly fights against evil and hardly rests
Shylen - childhood friends with Starseed and Finchly
    Young, naive, innocent, delicate
Finchly - childhood friends with Starseed and Shylen, bard's guild founder
    Much older than he appears, knows more secrets than almost anyone else, grown up nerd basically
Hothymar - Gaelwynn's lover
    Blessed with wisdom, highly skilled at everything he puts his mind to, annoyingly smart and gifted at everything
Gaelwynn - Hothymar's lover, Rashka's daughter
    Not afraid to dabble in the darker arts, smartest person she knows, a skilled artisan and craftsman

Burlybear - ancient being, Sprigget's long lost friend
    Not the brightest, but one of the most feared Heroes of Hexalon
Sprigget - ancient being, Burlybear's long lost friend, entrusted to protect the Earthroot Gem by the war council because he can elude any predator
    Mischevious, curious, super fast
Mareveth - Queen Ardent's mount, water being
    Dazzles with sheer natural beauty, extremely earnest and high amount of self respect. Only concerned with finding the Queen
Shalinara - loner, water being
    Had to choose a side, barely chose the free folk somewhat against her will, feels out of place with no home

Frostwing - Deathwing's mortal enemy, water being
    Loner, angry, furious, loves hoarding treasure
Rashka - Direwitch's brother, Gaelwynn's father
    Talks way too much, doesn't understand the urgency of the war, remembers everything
Grove Incarnate - first being to awaken on Hexalon
    Encouraging, ancient, fearsome, alive, just


*************************

VILLAINS

Humanoid:

Arkavax - Sir Wickworthy's mortal foe
Faelith - Starseed's mother
Jest - Jawn Jarley's brother
Direwitch - Rashka's sister
Vexxor - Leelia's half-brother (same mother, different father)

Natural Monsters:

Skyfury - Rendwhisp's kin
Galgathorn - corrupted by Vuul, then exceeded him in power
Behemoth - once a friend of Burlybear, but grew tired of his meekness and desired power
Underdweller - corrupted water being
Deathwing - Frostwing's mortal enemy, strongest natural being on Hexalon

Magical Monsters:

Mytherios - corrupted water being, hybrid beast, unnatural power derived from the Molten Seal
Hellfang - hybrid beast, unnatural power derived from the Molten Seal
Serpentress - hybrid beast, unnatural power derived from the Molten Seal
Crug - hybrid beast, unnatural power derived from the Molten Seal
Thrasp - corrupted water being, the Arch Demon's most powerful minion, has grown even more powerful than the Arch Demon

Undead:

Ash - an ancient mad king of Hexalon resurrected by Vuul
Greeves - corrupted by Vuul, a former advisor to the war council that sought power over peace
Vuul - serves the Demon of Allfire and mastered the demonic art of dark resurrection and curses

Demons:

Qlaxxis - serves noone but himself, an absolute chaos agent and rogue demon, unpredictable and shrewd in his craft
Arch Demon - created by the King of Flame as an immortal demon and his right-hand captain
Demon of Allfire - the only demon to challenge the King of Flame in power, and even exceeds him in knowledge and intellect
King of Flame - pure evil, the most powerful being in all of Hexalon



Other Connections:

The Water Beings were cursed by Vuul
The Molten Seal was created by the Arch Demon
The Bard's Guild was founded by Finchly
