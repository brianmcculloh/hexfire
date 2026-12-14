# Hexfire TODO List

Queue:

Check placement of all new tip speech boxes (reset tips and play through)

When usage resets, do an Opus High pass on:
    --rework the auto-suppression options into visual formations with tooltips
    --vortex spawn background animation effects
    --review for full TD type game feature set and then pivot to content updates only
    -- Ranks and titles
        -- player rank like chess just for tournaments/multiplayer
        -- total overall umbrella game progression with thresholds to hit new ranks
            -- wave group achieved, accolades earned, stars earned, achievements, etc.
            -- ranks should ber water warrior themed with cool water graphics

Test achievements
    --how do the widths and background frames look - they should be standardized

Current playtest phase: features
    --after we're done adding new features, then we need to transition to balance and bug playtests, not adding any new features (freeze them)

Current/next playtest notes:
    --as i go, tie in the end speech to beginning speeches for all heroes to create more conversational text
    --increased starting currency to 20k and increased tower prices across the board
    --reduced award amounts and streak amounts after wg10 this run because i had too much money
    --reworked shields and suppression bombs - burning containers weren't really hurting towers a lot but they were stacked with shields so see if same thing happens next run
    --by wg29 no towers were losing any health from fires or burning containers, and shields never seemed to matter
        --increase dps of burning vaults?
    --Need to do a hunter run and see how easy that is to accomplish, and make sure the required minimum number is doable but still feels hard and somewhat hurts chances of getting the other two awards.
    --jet towers never lost health in wave group 30 because their DPS was higher than blackfyre dps

Playthroughs needed after mechanics are solidified
    --a complete run to figure out end game currency and price scaling
    --a run chasing all three different archetypes
    --a run to figure out difficulty

BETA:
    --make sure all analytics possible are being tracked for later analytics stats and usage
    --ask if that's a good way to tweak balance later or if chat recommends some additional info
    --need to get this right before wasting precious beta testers' time


Explore tournament/bracket options for multiplayer
    -- see the multiplayer tournament agent chat for ideas
    

New items/mechanics to add:
--wheel spin mechanic where you collect 6 pie pieces to buy a wheel spin from the shop and then spin the wheel for a prize
    --collect crystals and get your fortune at the crystal witch? crystals from the free icon pack and then the color spinner purchased from the shop
    --opens a new modal themed after the crystal witch with a background and overlay modal that has the spin the wheel interface
--events that open minigames like a mini playfield they have to survive for x amount of time, collect x number of items, etc.
    --if they fail they just don't get the reward
--Fleeting map items only hit with suppression or water that spawn on edges and come towards the grove and detonate when they get there
    --these should be used to buy new items that reset a random shop item that is above the base price back to its base price
--Tower types should be taken into acount for special spawning items - some should only be able to be hit with suppression, and some only with water
--Samples and awards can be used/spent on super powerful items
--Awards threshold requirements can be called "decorations" or "accolades"
--items that call forth a random set of 3 heroes allowing the player to choose one to help with the current wave (can they stack for wave group 5?)
--Add Trifecta awards that the player receives for getting all three awards for any group

After we finish our mechanics runs, do some runs for balance without changing any major mechanics
    --do all three archetype runs and try some hybrid runs
After the balance runs are done let's stress test for bugs

quests unlockable with certain award reqs (wait for usage to reset on 11/4)
    --each side of the main map has a quest opening
        --they should be tied to specific character lore, but they should be new neutral characters
        --you can only accept one at a time and can only be filling one requirement at a time.
            --if you stop collecting for one and switch to the other, should the original one reset?
    --when a quest is accepted it is achieved by hitting all requirements
        --example: 10,000 fires, 100 vortexes, 10 hunter awards, etc.
    --quests grant research (better term?)
        --velocity: increases speed of projectiles
        --immunity: rain and spread towers immune to burning containers
        --adaptivity: jet towers concentrate all of their total area power on actual fires (including items)
        --gravity: pulsing towers have a 50% fall off ring beyond the first ring
        --rigidity: all shield amounts are doubled
        --explosivity: all suppresion bombs get +2 uses and double damage
    --they should boost existing archetypes like vortext hunter, suppressor, treasure hunter, etc.
    --questgiver sprites can literally be floating outside the map edge they're tied to
    --towers currently boosted:
        --jet       1
        --spread    1
        --rain      1
        --pulsing   1
        --perimeter 1
        --bomber    1
        --sentinel  1
        --charge    1
    -questgiver scroll ideas
        --no empty dungeons
        --level one tower boost

special objects that do cool things when extinguished:
    --deal damage to all vortexes
    --extinguish 50 random fires
    --refill shields of all towers by 25%
    --heal all towers to full
    --etc.

Future enhancements: (to be worked on after beta testing)
--Bounties
--Cut scenes
--Mobile
--Multiplayer:
Start the game at the same time, 30 seconds placement phase, can earn pause tokens in 10 second increments to use. the game is in multiplayer mode and confirm modals no longer puase the game. if a player gets disconnected it "freezes" the game, which makes it paused but unplayable. the player should be able to rejoin. there needs to be chat. they can both agree to freeze the game for a certain length of time or until they both agree to unfreeze it. turn this into a bracket tournament weekly. this might not work though because a single game takes of 7 hours to complete, so instead... maybe you play your wave group 30 starting state against other players just for wave group 30 (same seed) to see who lasts the longest.
--Difficulty settings - harder difficulties:
    --increased spread rates
    --increased random spawn rates
    --increased fire health
    --increased fire damage
    --increased vortex spawn rates
    --increased vortex speeds
    --shorter average path lengths

Achievements/Bounties (are these separate?)
    --randomly appear on one of the 6 corners of the map? (maybe too similar to quest mechanic)
    --open up one complete side of the map with a mini "playfield" like sonic spinball?
    --actual accepted bounties stack up in bounty log until completed
    --they each give a random specific bounty:
        --clear first ring of hexes around all spawners at the same time
        --clear paths and grove of all fires for at least 1 second
        --flood two dungeon entrances in the same wave (gets harder on higher wave groups)
        --destroy x burning vaults in the same wave
        --destroy x amount of vortexes when on an adjacent grove hex
        --complete a wave without any towers losing any HP (losing shield is fine)
        --defeat a specific boss without using any tree juice or items?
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
        --x total temporary power ups active at one time
        --get a 5/10/20 award streak
        --a run with 100% award rate (every group has at least 1 award)
        --all three awards for a single group


Polish:
no orphaned words in any speech bubbles
setting to hide all hotkey hints from displaying
confirm dialog checkmarks for "don't show again" for each dialog type
Advanced tower stats that show things like total max stopping power, versatility, etc.
Add tower keywords to statistics descriptions:
    periodic, projectile, rotatable, auto-rotating, configurable, etc.
final performance optimization pass
Full hotkey pass (pause, resume, etc.)
    --hotkey overlay toggle window
Fix AI descriptions everywhere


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
Finchly — Singing (spread resistance +50%)
Gaelwynn — Safety (fire resistance +50%; secondary if Fire Resistance locked: vortex spawn rate ×2, vortex speed ×0.5)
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
Grove Incarnate — The Ancient Blessing (throws 2 tree juices and 3 of each water item onto random hexes every 60s; groups 22–29)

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
Arch Demon - created by the King of Flame as an immortal demon and his right-hand captain, creator of the Molten Seal
Demon of Allfire - the only demon to challenge the King of Flame in power, and even exceeds him in knowledge and intellect
King of Flame - pure evil, the most powerful being in all of Hexalon



Other Connections:

The Water Beings were cursed by Vuul
The Molten Seal was created by the Arch Demon
The Bard's Guild was founded by Finchly
