/**
 * Boss and hero character patterns.
 * BOSS_PATTERNS: boss waves (5th wave of each group)
 * HERO_PATTERNS: wave complete modal heroes
 * Endless (wave group > final campaign): use row (campaignEnd + 1) for mechanics/speech when present (e.g. 23); boss portraits stay on the final campaign art.
 *
 * Per-ability screenShake: true|false (default true). Gated by the Screen Shake setting.
 */

// TEXT EFFECTS
// Colors and effects are separate and combinable. Use multiple classes together.
//
// COLORS (6): grove, water, fire, upgrade, hexalon, rainbow
//   Each has 3 variations:
//   - text-[color]         solid color
//   - text-gradient-[color] animated gradient
//   - text-cycle-[color]    animated color transition
//
// EFFECTS (combinable with any color):
//   - text-wave            wave animation (slower)
//   - text-wave-fast        wave animation (faster)
//   - text-glow            static glow (uses currentColor)
//   - text-glow-pulse       pulsing glow
//   - text-breathe          letter-spacing pulse
//   - text-jitter           rapid flicker
//   - text-jitter-fast      wobble
//   - text-shimmer          light sweep
//   - text-grow-pulse       text scales larger/smaller
//
// FIRE TYPES (game-specific): text-fire-cinder, text-fire-flame, text-fire-blaze,
//   text-fire-firestorm, text-fire-inferno, text-fire-cataclysm
//
// UTILITY: text-uppercase
//
// Examples:
//   <span class="text-fire">fire</span>
//   <span class="text-wave text-water">water wielder</span>
//   <span class="text-gradient-grove text-glow">shop</span>
//   <span class="text-jitter text-fire text-uppercase">BOSSES</span>
//   <span class="text-cycle-rainbow text-glow-pulse">rainbow pulse</span>

export const BOSS_PATTERNS = {
    1: {
      name: 'Arkavax',
      title: 'The Guardian',
      speechBubbles: [
        'What? Water on Hexalon?? <span class="text-gradient-fire text-jitter-fast">BLASPHEMY!</span>', 
        'Wait until <span class="text-fire text-jitter-fast">Faelith</span> hears of this!!!'
      ],
      powerActivationSpeech: ['<span class="text-fire text-glow text-jitter text-uppercase">Rain of fire!</span>', '<span class="text-fire text-breathe text-uppercase">Flame barrage!</span>', '<span class="text-gradient-fire text-glow">Death by fire!</span>'],
      abilities: [
        {
          type: 'scatter-strike',
          screenShake: true,
          name: 'Scatter Strike',
          description: 'Ignites 30 random hexes across the map every 15s',
          interval: 15,
          soundMode: 'once',
          params: {
            hexCount: 30,
            staggerRange: { min: 50, max: 200 }
          }
        }
      ]
    },
    2: {
      name: 'Faelith',
      title: 'The Enlightened',
      speechBubbles: [
        'You may have bested Arkavax, but your silly contraptions are no match for the consecrated flames of <span class="text-fire text-jitter-fast">Faelith!</span>',
        'Gods of fire<br /><span class="text-breathe text-fire-inferno text-glow">avenge me!!!</span>'
      ],
      powerActivationSpeech: ['<span class="text-fire-cinder text-jitter text-glow text-uppercase">Face the divine</span>', '<span class="text-fire-flame text-jitter text-glow text-uppercase">Feel the holy wrath</span>', '<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Fear the fire gods</span>'],
      abilities: [
        {
          type: 'holy-fire',
          screenShake: true,
          name: 'Blasphemous Fire',
          description: 'Ignites a cross-shaped hex pattern across the map every 15s',
          interval: 15,
          soundMode: 'once',
          params: {
            staggerPerHex: 70
          }
        }
      ]
    },
    3: {
      name: 'Ash',
      title: 'The Caller',
      speechBubbles: [
        'Kli\'kesh roth ithi calleth vaxath\'aniti! Shagol mavaxath\'aniti!!!<br />translation: <span class="text-breathe text-fire text-glow text-uppercase">die!!!</span>',
        'Ach\'ich vaxath\'aniti! Shagol zekas, mavaxath!!!<br />translation: <span class="text-breathe text-fire text-glow text-uppercase">Noooo!!!</span>'
      ],
      powerActivationSpeech: ['<span class="text-fire-cinder text-jitter text-glow text-uppercase">Vaxath\'aniti!</span>', '<span class="text-fire-flame text-jitter text-glow text-uppercase">Sharsh\'ishi vath!</span>', '<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Gol\'shanishi styth!</span>'],
      abilities: [
        {
          type: 'fireball',
          screenShake: true,
          name: 'Fireball',
          description: 'Ignites two hex clusters on the map every 15s',
          interval: 15,
          soundMode: 'once',
          params: {
            staggerPerRing: 130
          }
        }
      ]
    },
    4: {
      name: 'Jest',
      title: 'The Shrewd',
      speechBubbles: [
        'Two things you should know about <span class="text-fire text-jitter-fast text-glow">Jest</span>: he refers to himself in the third person, and he always says things in pairs.<br />You are........ <span class="text-breathe text-fire text-glow text-uppercase">confused!</span>',
        '<span class="text-fire text-jitter-fast text-glow">Jest</span> is defeated! He is vanquished!'
      ],
      powerActivationSpeech: ['<span class="text-fire-flame text-jitter text-glow text-uppercase">Gotcha!</span>', '<span class="text-fire-cinder text-glow-pulse text-uppercase">Having fun?!</span>', '<span class="text-fire text-breathe text-uppercase text-glow">Joke\'s on you!</span>'],
      abilities: [
        {
          type: 'distraction',
          screenShake: true,
          name: 'Distraction',
          description: 'Ignites random map edges and then targets a path every 15s',
          interval: 15,
          soundMode: 'once',
          params: {
            edgeHexCount: 15,
            edgeStagger: 120,
            pathDelay: 800,
            pathStagger: 50
          }
        }
      ]
    },
    5: {
      name: 'Direwitch',
      title: 'The Matriarch',
      speechBubbles: [
        'Did my jabbering fool of a brother Rashka send you? A <span class="text-breathe text-fire-inferno text-glow">hex</span> upon all that you desire!',
        'Back to the <span class="text-fire text-glow-pulse">shadows</span> I go to rebuild my power.....'
      ],
      powerActivationSpeech: ['<span class="text-jitter-fast text-cycle-fire text-uppercase">A curse upon you both!</span>', '<span class="text-cycle-fire text-fitter text-uppercase">I see your precious items!</span>', '<span class="text-fire-firestorm text-jitter text-glow text-uppercase">You and Rashka shall both die!!</span>'],
      abilities: [
        {
          type: 'cursefire',
          screenShake: true,
          name: 'Cursefire',
          description: 'Targets all spawned items on the map and a random tower every 10s',
          interval: 10,
          soundMode: 'once',
          params: {
            staggerPerTarget: 80 // Milliseconds between each hex strike
          }
        },
      ]
    },
    6: {
      name: 'Vexxor',
      title: 'The Hex Lord',
      speechBubbles: [
        'Stay away from my sister or I will surround you with <span class="text-fire text-wave text-uppercase">flame!</span>',
        'My sister has betrayed me!!!'
      ],
      powerActivationSpeech: ['Doom <span class="text-jitter-fast text-cycle-fire text-uppercase">surrounds</span> you!', 'Become encircled in <span class="text-jitter-fast text-cycle-fire text-uppercase">flame!</span>', 'Leelia, what are you doing??'],
      abilities: [
        {
          type: 'surround',
          screenShake: true,
          name: 'Surround',
          description: 'Ignites a random ring of hexes centered around the Ancient Grove every 20s',
          interval: 20,
          soundMode: 'loop',
          params: {
            staggerPerHex: 70, // Milliseconds between each hex ignition
            minRing: 4,       // Minimum ring (2 = outside grove)
            maxRing: 10       // Maximum ring (half of MAP_SIZE for 21)
          }
        },
      ]
    },
    7: {
      name: 'Skyfury',
      title: 'The Flayer',
      speechBubbles: [
        'Friends with Rendwhisp are you? He is my kin, not yours!!',
        'Nooooo... Cloudband was to be mine alone!'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Liquid fire!</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">Death from above!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Be covered in flame!</span>'],
      abilities: [
        {
          type: 'napalm',
          screenShake: true,
          name: 'Napalm',
          description: 'Ignites two adjacent rows of hexes across the map every 15s',
          interval: 15,
          soundMode: 'once',
          params: {
            staggerPerHex: 80 // Milliseconds between each hex on each row
          }
        },
      ]
    },
    8: {
      name: 'Mytherios',
      title: 'The Avenger',
      speechBubbles: [
        'I may have been cursed by Vuul, but I derive my power from the Molten Seal, and I worship its creator: the Arch Demon.',
        'I retreat to my master, The Arch Demon. He will soon destroy you!!'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Pick that up? Burn!</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">Your greed is foolish!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Should have left that alone!</span>'],
      abilities: [
        {
          type: 'provoked-burn',
          screenShake: true,
          name: 'Provoked Burn',
          description: 'Ignites a straight line through the Ancient Grove whenever you collect a map item or destroy a water tank.',
          trigger: 'map item collected',
          soundMode: 'once',
          params: {
            delayMs: 800,
            staggerPerHex: 50,
            strikeGapMs: 150 // Small gap between chained firings (and their screen shakes)
          }
        },
      ]
    },
    9: {
      name: 'Greeves',
      title: 'The Explorer',
      speechBubbles: [
        'That pathetic War Council I used to advise on has led you astray. <span class="text-hexalon text-grow-pulse">Vuul</span> has mastered dark resurrection, and it is he that I now serve.',
        'My lantern! It..... it\'s going out! Vuul, don\'t forget me!!!'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">No path is safe!</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">Lock on!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">See the light of my lantern!</span>'],
      abilities: [
        {
          type: 'heat-seek',
          screenShake: true,
          name: 'Heat Seek',
          description: 'Strikes all paths twice every 15s',
          interval: 15,
          soundMode: 'multiple',
          params: {
            staggerMs: 400,
            passes: 2 // Each path is struck once per pass, alternating paths
          }
        },
      ]
    },
    10: { 
      name: 'Vuul',
      title: 'The Marked',
      speechBubbles: [
        'The <span class="text-fire-cinder text-jitter text-glow">Valley of Blight</span> bears my mark. And soon, so will your precious <span class="text-gradient-grove">Grove</span>.',
        'My mark... it is.... erased! <span class="text-jitter-fast text-fire text-glow text-uppercase">Impossible!!!</span>'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">X marks the spot!</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">Receive my mark!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">My mark is permanent!</span>'],
      abilities: [
        {
          type: 'mark-of-flame',
          screenShake: true,
          name: 'Mark of Flame',
          description: 'Ignites a giant X pattern through the Ancient Grove every 15s',
          interval: 15,
          soundMode: 'once',
          params: {
            staggerPerHex: 110 // Milliseconds between each hex ignition along each diagonal
          }
        },
      ]
    },
    11: { 
      name: 'Galgathorn',
      title: 'The Sabateur',
      speechBubbles: [
        'Your towers. Your items. Your hope. All too easily destroyed.',
        'Just wait until you face the Arch Demon!!!'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Pitiful towers!</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">You thought you were winning?!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Sabatoge!!</span>'],
      abilities: [
        {
          type: 'piercing-flame',
          screenShake: true,
          name: 'Piercing Flame',
          description: 'Ignites all player-placed items with the strongest available fire every 20s',
          interval: 20,
          soundMode: 'multiple',
          params: {
            staggerPerTarget: 200 // Milliseconds between each strike
          }
        },
      ]
    },
    12: { 
      name: 'Hellfang',
      title: 'The Decorated',
      speechBubbles: [
        'Your contraptions are cute. Perfect fodder for my flames.',
        'The Molten Seal has failed me!!!'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Fires of Hell, Burn!</span>', '<span class="text-fire-inferno text-jitter text-glow">Try to stop THESE flames!!!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Fires, burn brighter!</span>'],
      abilities: [
        {
          type: 'hell-stoke',
          screenShake: true,
          name: 'Hell Stoke',
          description: 'Strengthens all burning fires and then spawns 5 randomly placed fast vortexes every 15s',
          interval: 15,
          soundMode: 'once',
          params: {
            staggerPerHex: 10, // Milliseconds between each hex strike
            fastVortexCount: 5,
            vortexStaggerMs: 250, // Milliseconds between each fast vortex after the strikes
            minGroveDistance: 3 // Hexes from the nearest Ancient Grove tile
          }
        },
      ]
    },
    13: { 
      name: 'Serpentress',
      title: 'The Crazed',
      speechBubbles: [
        'Behold, I wield <span class="text-gradient-fire text-glow text-uppercase">chaos!</span> Hail the Molten Seal forever!',
        'Hexalon burns from within!!!!'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow">Experience true chaos!</span>', '<span class="text-fire-inferno text-jitter text-glow">Stare into the fire!</span>', '<span class="text-fire-cataclysm text-jitter text-glow">I can do this all day!</span>'],
      abilities: [
        {
          type: 'serpentine-char',
          screenShake: true,
          name: 'Serpentine Char',
          description: 'Ignites a random serpentine path across the map every 15s of increasing length',
          interval: 15,
          soundMode: 'once',
          params: {
            staggerPerHex: 20,   // Milliseconds between each hex ignition
            startingLength: 20,  // Number of hexes for the first path
            incrementBy: 10       // Hexes to add each time the ability fires
          }
        },
      ]
    },
    14: { 
      name: 'Behemoth',
      title: 'The Ancient',
      speechBubbles: [
        '<span class="text-fire text-jitter-fast text-glow">Rooooaaaarrrr!!!</span> *snarl*...*growl*... Burlybear desires peace. How foolish of him!',
        '*choke*...*cough*...*gasp*...*sputter*... It can\'t be!!!!!!!'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow">Burlybear can\'t help you!</span>', '<span class="text-fire-inferno text-jitter text-glow">The flames are coming...</span>', '<span class="text-fire-cataclysm text-jitter text-glow">Hope you\'re not claustrophobic!</span>'],
      abilities: [
        {
          type: 'collapsing-fire',
          screenShake: true,
          name: 'Collapsing Fire',
          description: 'Ignites a ring of hexes every 15s progressing inward throughout the wave',
          interval: 15,
          soundMode: 'once',
          params: {
            staggerPerRing: 600 // Milliseconds between each ring igniting
          }
        },
      ]
    },
    15: { 
      name: 'Qlaxxis',
      title: 'The Colorful',
      speechBubbles: [
        'I appeal to no greater power than my own. Everything and everyone will burn, freefolk and fire lords alike.',
        'All.. color... fading... <span class="text-gradient-fire text-glow-pulse">awaaaaayyy.....</span>'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Sprawling, beautiful fire!</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">Color and flame!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">You\'re mine!!!</span>'],
      abilities: [
        {
          type: 'barrage-of-flames',
          screenShake: true,
          name: 'Barrage of Flames',
          description: 'Bursts of random fire every 10s of increasing strength and duration',
          interval: 10,
          soundMode: 'multiple',
          params: {
            startingDuration: 3,
            durationIncrement: 1,
            startingHexes: 4,
            hexIncrement: 2,
            strikeIntervalMs: 1000, // Milliseconds between strikes within a barrage (1 per second)
          }
        },
      ]
    },
    16: { 
      name: 'Crug',
      title: 'The Heavy',
      speechBubbles: [
        'That blasted Sprigget is always messing around. He can\'t outrun my flames, no matter how fast he is.',
        'I hate that stupid furry creature!!!'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Die Sprigget!</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">Quadruple impact!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Squash!!!!</span>'],
      abilities: [
        {
          type: 'meteor-strike',
          screenShake: true,
          name: 'Meteor Strike',
          description: 'Ignites four large clusters of hexes every 10s',
          interval: 10,
          soundMode: 'once',
          params: {
            clusterOffsetMs: 400,
            clusterRingCounts: [2, 3, 4, 5], // 7, 19, 37, 61 hexes
          }
        },
      ]
    },
    17: { 
      name: 'Underdweller',
      title: 'The Blind',
      speechBubbles: [
        'Blarg\'hargh chrinthalinara, shyrirah hyal! <span class="text-fire-inferno text-jitter-fast text-glow text-uppercase">Arbaxyth syaheth!</span>.',
        'Gggrrrghhrrrrgghhhhhhhhhh...... *gurgle* *gasp* !!!!'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Hythilith byal!</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">Feenythlex\'highyl!!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Blargglelith gratch!!!!</span>'],
      abilities: [
        {
          type: 'array-of-flames',
          screenShake: true,
          name: 'Array of Flames',
          description: 'Ignites every third hex on the map every 15s',
          interval: 15,
          soundMode: 'once',
          params: {
            staggerPerHex: 25,
            hexStep: 3, // Hit every third hex
          }
        },
      ]
    },
    18: { 
      name: 'Arch Demon',
      title: 'The Immortal',
      speechBubbles: [
        'Ah, you have arrived. My minions have alerted me to your previous deeds, which cease now. I made the Molten Seal, and only I control it.',
        'My <span class="text-fire-cataclysm text-glow-pulse">immortatity</span> is unquestioned. I WILL see you again.'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Behold your doom!</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">Amplified fire!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Your fate is Sealed!</span>'],
      abilities: [
        {
          type: 'doomfire',
          screenShake: true,
          name: 'Doomfire',
          description: 'Increases area of the strongest burning fire type every 10s, with a 3-strike pattern every 3rd time.',
          interval: 10,
          soundMode: 'once',
          params: {
            staggerPerHex: 50,
            fallbackHexCount: 10, // Random hexes struck when no strongest-type hexes are burning
            tripleStaggerMs: 500, // Stagger between the 3 strikes when it fires the triple (every 3rd activation)
          }
        },
      ]
    },
    19: { 
      name: 'Thrasp',
      title: 'The Pursuer',
      speechBubbles: [
        '*Hiisssssss* Who is thisssss... <br /><span class="text-fire text-breathe text-glow">tresspasssser?!?!</span>',
        'I\'ve been <br /><span class="text-fire text-breathe text-glow">ssssstymied!!!!</span>'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">Receive your lashings!</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">More..... MORE!!!!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">You will be dessstroyed!!</span>'],
      abilities: [
        {
          type: 'firelash',
          screenShake: true,
          name: 'Firelash',
          description: 'Ignites a 3-wide slash across the map, increasing in frequency over time',
          interval: 20, // First fire at 25s; then 20, 15, 10, 8, 6, 5, 4, 3, 2, 1...
          soundMode: 'once',
          params: {
            intervals: [19, 18, 17, 16, 15, 13, 11, 10, 9, 8, 7, 6, 4, 3, 2, 2], // Seconds between activations (indexed by activation count)
            staggerPerGroup: 30, // ms between each group of 3 hexes along the slash (total slash < 2s)
          }
        },
      ]
    },
    20: { 
      name: 'Demon of Allfire',
      title: 'The Knower',
      speechBubbles: [
        'So, mortal, you have defeated many fire lords on Hexalon? I taught them <br /><span class="text-gradient-fire text-breathe text-glow">everything</span><br /> they know.',
        'I will descend... and I will gain even more strength...'
      ],
      powerActivationSpeech: ['<span class="text-fire-firestorm text-jitter text-glow text-uppercase">All power is my power</span>', '<span class="text-fire-inferno text-jitter text-glow text-uppercase">Hexalon\'s flames are my flames</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">All knowledge is my knowledge</span>'],
      abilities: [
        {
          type: 'legion',
          screenShake: true,
          name: 'Legion',
          description: 'Casts two random powers every 10s',
          interval: 10,
          soundMode: 'once',
          params: {
            staggerMs: 1200, // Delay between first and second ability
            // Subset: type string, or { type, params? } to override. Name/params come from original definition.
            abilitySubset: [
              'holy-fire',
              'distraction',
              'surround',
              'napalm',
              'mark-of-flame',
              'serpentine-char',
              'collapsing-fire',
              'meteor-strike',
              'scatter-strike',
              'firelash',
              'doomfire',
              'array-of-flames',
              'heat-seek',
              'piercing-flame',
              'cursefire',
            ]
          }
        },
      ]
    },
    21: { 
      name: 'Deathwing',
      title: 'The Collector',
      speechBubbles: [
        'Aaahhh, the mortal alien. I have a sacred fire that exceeds the heat of any natural flame. I indeed have a <span class="text-fire-cataclysm text-glow-pulse">great furnace</span> within me...',
        'I now summon the ultimate power of Hexalon. He will deal with you!!!'
      ],
      powerActivationSpeech: ['<span class="text-upgrade text-jitter text-glow text-uppercase">Mine!! Allllll mine!!</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">I breathe death!</span>', '<span class="text-hexalon text-jitter text-glow text-uppercase">No inch of Hexalon is safe!!</span>'],
      abilities: [
        {
          type: 'fire-breathe',
          screenShake: true,
          name: 'Fire Breathe',
          description: 'Progressively blankets the map with fire every 10s.',
          interval: 10,
          soundMode: 'once',
          params: {
            hexCount: 65,  // Hexes on the first cast (+ CONFIG.FIRE_BREATHE_HEX_INCREMENT_PER_CAST each later cast)
            staggerMs: 25, // Delay between each hex
          }
        },
      ]
    },
    22: { 
      name: 'King of Flame',
      title: 'The Uncreated',
      speechBubbles: [
        'You think you are powerful. You have faced nothing yet. Prepare to understand the <span class="text-fire-cataclysm text-glow-pulse text-uppercase">true power</span> seated at the core of Hexalon. <br /><span class="text-fire text-breathe text-glow text-uppercase">My power</span>.',
        'Wretched alien filth... I\'m eternal, uncreated, unstoppable...........<span class="text-fire-inferno text-glow text-uppercase">FOREVER!!!!</span>'
      ],
      powerActivationSpeech: ['<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Be purified</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">There is no escape</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Receive your punishment</span>'],
      abilities: [
        {
          type: 'purify',
          screenShake: true,
          name: 'Purify',
          description: 'Ignites 100 random hexes every 15s with a 3-strike pattern every third time, then spawns a growing number of fast vortexes.',
          interval: 15,
          soundMode: 'once',
          params: {
            hexCount: 100,
            staggerRange: { min: 50, max: 100 },
            tripleStaggerMs: 500, // Stagger between the 3 strikes when it fires the triple (every 3rd activation)
            pathEndVortexDelayMs: 1000, // Pause after the third strike before the path-end vortexes begin
            pathEndVortexStaggerMs: 300, // After each triple, fast vortexes at every path end; 1 per path, then 2, then 3...
          }
        }
      ]
    },
    23: { 
      name: 'King of Flame',
      title: 'The Uncreated',
      speechBubbles: [
        'I told you I was unstoppable, but you didn\'t listen. My power only grows <span class="text-fire-cataclysm text-glow-pulse text-uppercase">stronger</span> with each passing moment.',
        'As long as Hexalon remains, I will remain!'
      ],
      powerActivationSpeech: ['<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Be purified</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">There is no escape</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Receive your punishment</span>'],
      abilities: [
        {
          type: 'purify',
          screenShake: true,
          name: 'Purify',
          description: 'Ignites 100 random hexes every 15s with a 3-strike pattern every third time, then spawns a growing number of fast vortexes.',
          interval: 15,
          triggerAt: 3,
          soundMode: 'once',
          params: {
            hexCount: 100,
            staggerRange: { min: 50, max: 100 },
            tripleStaggerMs: 500, // Stagger between the 3 strikes when it fires the triple (every 3rd activation)
            pathEndVortexDelayMs: 1000, // Pause after the third strike before the path-end vortexes begin
            pathEndVortexStaggerMs: 300, // After each triple, fast vortexes at every path end; 1 per path, then 2, then 3...
          }
        },
        {
          type: 'summon-boss',
          screenShake: true,
          name: 'Summon',
          description: 'Summons a past fire lord to the fight',
          triggerAt: 7, // seconds into the wave (fires once)
          soundMode: 'once',
          activationSpeech: 'Come forth, <span class="text-fire-inferno text-jitter text-glow text-uppercase">Ash</span>',
          params: {
            bossName: 'Ash',
          },
        },
      ]
    },
    24: { 
      name: 'King of Flame',
      title: 'The Uncreated',
      speechBubbles: [
        'You and your pitiful tree friends think you can stand against the deepmost evil? You are fools!',
        'This defeat is no defeat at all...'
      ],
      powerActivationSpeech: ['<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Be purified</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">There is no escape</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Receive your punishment</span>'],
      abilities: [
        {
          type: 'purify',
          screenShake: true,
          name: 'Purify',
          description: 'Ignites 100 random hexes every 15s with a 3-strike pattern every third time, then spawns a growing number of fast vortexes.',
          interval: 15,
          triggerAt: 3,
          soundMode: 'once',
          params: {
            hexCount: 100,
            staggerRange: { min: 50, max: 100 },
            tripleStaggerMs: 500, // Stagger between the 3 strikes when it fires the triple (every 3rd activation)
            pathEndVortexDelayMs: 1000, // Pause after the third strike before the path-end vortexes begin
            pathEndVortexStaggerMs: 300, // After each triple, fast vortexes at every path end; 1 per path, then 2, then 3...
          }
        },
        {
          type: 'summon-boss',
          screenShake: true,
          name: 'Summon',
          description: 'Summons a past fire lord to the fight',
          triggerAt: 7, // seconds into the wave (fires once)
          soundMode: 'once',
          activationSpeech: 'Come forth, <span class="text-fire-inferno text-jitter text-glow text-uppercase">Vexxor</span>',
          params: {
            bossName: 'Vexxor',
          },
        },
      ]
    },
    25: { 
      name: 'King of Flame',
      title: 'The Uncreated',
      speechBubbles: [
        'Now, it is time... to <span class="text-fire-cataclysm text-glow-pulse text-uppercase">die!</span>',
        'You have not yet felt true despair!!!'
      ],
      powerActivationSpeech: ['<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Be purified</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">There is no escape</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Receive your punishment</span>'],
      abilities: [
        {
          type: 'purify',
          screenShake: true,
          name: 'Purify',
          description: 'Ignites 100 random hexes every 15s with a 3-strike pattern every third time, then spawns a growing number of fast vortexes.',
          interval: 15,
          triggerAt: 3,
          soundMode: 'once',
          params: {
            hexCount: 100,
            staggerRange: { min: 50, max: 100 },
            tripleStaggerMs: 500, // Stagger between the 3 strikes when it fires the triple (every 3rd activation)
            pathEndVortexDelayMs: 1000, // Pause after the third strike before the path-end vortexes begin
            pathEndVortexStaggerMs: 300, // After each triple, fast vortexes at every path end; 1 per path, then 2, then 3...
          }
        },
        {
          type: 'summon-boss',
          screenShake: true,
          name: 'Summon',
          description: 'Summons a past fire lord to the fight',
          triggerAt: 7, // seconds into the wave (fires once)
          soundMode: 'once',
          activationSpeech: 'Come forth, <span class="text-fire-inferno text-jitter text-glow text-uppercase">Vuul</span>',
          params: {
            bossName: 'Vuul',
          },
        },
      ]
    },
    26: { 
      name: 'King of Flame',
      title: 'The Uncreated',
      speechBubbles: [
        'No device of yours can harm me. Why do you continue to try? I wield a dark power the universe has never seen!',
        'You have provoked me. Bad mistake!'
      ],
      powerActivationSpeech: ['<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Be purified</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">There is no escape</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Receive your punishment</span>'],
      abilities: [
        {
          type: 'purify',
          screenShake: true,
          name: 'Purify',
          description: 'Ignites 100 random hexes every 15s with a 3-strike pattern every third time, then spawns a growing number of fast vortexes.',
          interval: 15,
          triggerAt: 3,
          soundMode: 'once',
          params: {
            hexCount: 100,
            staggerRange: { min: 50, max: 100 },
            tripleStaggerMs: 500, // Stagger between the 3 strikes when it fires the triple (every 3rd activation)
            pathEndVortexDelayMs: 1000, // Pause after the third strike before the path-end vortexes begin
            pathEndVortexStaggerMs: 300, // After each triple, fast vortexes at every path end; 1 per path, then 2, then 3...
          }
        },
        {
          type: 'summon-boss',
          screenShake: true,
          name: 'Summon',
          description: 'Summons a past fire lord to the fight',
          triggerAt: 7, // seconds into the wave (fires once)
          soundMode: 'once',
          activationSpeech: 'Come forth, <span class="text-fire-inferno text-jitter text-glow text-uppercase">Galgathorn</span>',
          params: {
            bossName: 'Galgathorn',
          },
        },
      ]
    },
    27: { 
      name: 'King of Flame',
      title: 'The Uncreated',
      speechBubbles: [
        'I am the first and last. The beginning and the end. The fire and the ash.',
        'You will never defeat me. Do you not see???'
      ],
      powerActivationSpeech: ['<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Be purified</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">There is no escape</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Receive your punishment</span>'],
      abilities: [
        {
          type: 'purify',
          screenShake: true,
          name: 'Purify',
          description: 'Ignites 100 random hexes every 15s with a 3-strike pattern every third time, then spawns a growing number of fast vortexes.',
          interval: 15,
          triggerAt: 3,
          soundMode: 'once',
          params: {
            hexCount: 100,
            staggerRange: { min: 50, max: 100 },
            tripleStaggerMs: 500, // Stagger between the 3 strikes when it fires the triple (every 3rd activation)
            pathEndVortexDelayMs: 1000, // Pause after the third strike before the path-end vortexes begin
            pathEndVortexStaggerMs: 300, // After each triple, fast vortexes at every path end; 1 per path, then 2, then 3...
          }
        },
        {
          type: 'summon-boss',
          screenShake: true,
          name: 'Summon',
          description: 'Summons a past fire lord to the fight',
          triggerAt: 7, // seconds into the wave (fires once)
          soundMode: 'once',
          activationSpeech: 'Come forth, <span class="text-fire-inferno text-jitter text-glow text-uppercase">Hellfang</span>',
          params: {
            bossName: 'Hellfang',
          },
        },
      ]
    },
    28: { 
      name: 'King of Flame',
      title: 'The Uncreated',
      speechBubbles: [
        'I grow tired of toying with you for sport. It is time to <span class="text-fire-cataclysm text-glow-pulse text-uppercase">end it!!!</span>',
        'You have failed your friends, and you have failed Hexalon.'
      ],
      powerActivationSpeech: ['<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Be purified</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">There is no escape</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Receive your punishment</span>'],
      abilities: [
        {
          type: 'purify',
          screenShake: true,
          name: 'Purify',
          description: 'Ignites 100 random hexes every 15s with a 3-strike pattern every third time, then spawns a growing number of fast vortexes.',
          interval: 15,
          triggerAt: 3,
          soundMode: 'once',
          params: {
            hexCount: 100,
            staggerRange: { min: 50, max: 100 },
            tripleStaggerMs: 500, // Stagger between the 3 strikes when it fires the triple (every 3rd activation)
            pathEndVortexDelayMs: 1000, // Pause after the third strike before the path-end vortexes begin
            pathEndVortexStaggerMs: 300, // After each triple, fast vortexes at every path end; 1 per path, then 2, then 3...
          }
        },
        {
          type: 'summon-boss',
          screenShake: true,
          name: 'Summon',
          description: 'Summons a past fire lord to the fight',
          triggerAt: 7, // seconds into the wave (fires once)
          soundMode: 'once',
          activationSpeech: 'Come forth, <span class="text-fire-inferno text-jitter text-glow text-uppercase">Serpentress</span>',
          params: {
            bossName: 'Serpentress',
          },
        },
      ]
    },
    29: { 
      name: 'King of Flame',
      title: 'The Uncreated',
      speechBubbles: [
        'The time has come!!! You will now experience the full extent of my power. Good bye, weak and pathetic imbicile.',
        'How??? How have you discovered the source of my power??? Noooooooo.....'
      ],
      powerActivationSpeech: ['<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Be purified</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">There is no escape</span>', '<span class="text-fire-cataclysm text-jitter text-glow text-uppercase">Receive your punishment</span>'],
      abilities: [
        {
          type: 'purify',
          screenShake: true,
          name: 'Purify',
          description: 'Ignites 100 random hexes every 15s with a 3-strike pattern every third time, then spawns a growing number of fast vortexes.',
          interval: 15,
          triggerAt: 3,
          soundMode: 'once',
          params: {
            hexCount: 100,
            staggerRange: { min: 50, max: 100 },
            tripleStaggerMs: 500, // Stagger between the 3 strikes when it fires the triple (every 3rd activation)
            pathEndVortexDelayMs: 1000, // Pause after the third strike before the path-end vortexes begin
            pathEndVortexStaggerMs: 300, // After each triple, fast vortexes at every path end; 1 per path, then 2, then 3...
          }
        },
        {
          type: 'summon-boss',
          screenShake: true,
          name: 'Summon',
          description: 'Summons a past fire lord to the fight',
          triggerAt: 7, // seconds into the wave (fires once)
          soundMode: 'once',
          activationSpeech: 'Come forth, <span class="text-fire-inferno text-jitter text-glow text-uppercase">Arch Demon</span>',
          params: {
            bossName: 'Arch Demon',
          },
        },
      ]
    },
  };

// Hero patterns by wave group (hero1.png, hero2.png, etc. in creatures folder)
// Displayed in wave complete modal with name/title pill overlay
// speechBubbles: placement/complete text supports HTML for styling
// powers: active on boss wave (5th wave of each group); bossWaveSpeech shown when that wave begins
// Optional requiresMetaUnlock + whenMetaLocked: use secondary params/description/speech while that meta item is locked (power name stays the same)

/** Default hero power — override per hero in HERO_PATTERNS when customizing. */
export const DEFAULT_HERO_POWER = {
  type: 'knights-blessing',
          screenShake: true,
  name: "The Knight's Blessing",
  description: 'Jet tower strength is doubled.',
  params: {
    jetStrengthMultiplier: 2.0,
  },
};

/** Default boss-wave intro line — override per hero via bossWaveSpeech. */
export const DEFAULT_HERO_BOSS_WAVE_SPEECH =
  'The <span class="text-grove text-glow">Knight\'s Blessing</span> doubles the strength of your jet towers!';

/** Grove Incarnate boss-wave power (groups 22–29). */
export const GROVE_INCARNATE_ANCIENT_BLESSING_POWER = {
  type: 'ancient-blessing',
  screenShake: false,
  name: 'The Ancient Blessing',
  description: 'Throws 3 of each water item and 2 tree juices onto the map every 60 seconds.',
  firstInterval: 2,
  interval: 60,
  soundMode: 'once',
  activationSpeech: [
    '<span class="text-gradient-grove text-glow">Drink of the living grove!</span>',
    '<span class="text-cycle-grove text-glow">Quench the parched earth!</span>',
    '<span class="text-grove text-glow text-uppercase">Take these gifts!</span>',
  ],
  params: {},
};

export const GROVE_INCARNATE_ANCIENT_BLESSING_SPEECH =
  'The <span class="text-gradient-grove text-glow">Ancient Blessing</span> throws tree juice and water onto unburned ground!';

export const HERO_PATTERNS = {
    1: { name: 'Sir Wickworthy', title: 'Knight of the Grove', speechBubbles: [
      { 
        /*placement: `
        <span class="text-water">water</span> <span class="text-grove">grove</span> <span class="text-fire">fire</span> <span class="text-upgrade">upgrade</span><br />
        <span class="text-hexalon">hexalon</span> <span class="text-fire-cinder">cinder</span> <span class="text-fire-flame">flame</span> <span class="text-fire-blaze">blaze</span><br />
        <span class="text-fire-firestorm">firestorm</span> <span class="text-fire-inferno">inferno</span> <span class="text-fire-cataclysm">cataclysm</span><br />
        <span class="text-water text-glow">water glow</span> <span class="text-fire text-glow">fire glow</span><br />
        <span class="text-grove text-glow-pulse">grove glow pulse</span> <span class="text-upgrade text-glow-pulse">upgrade glow pulse</span><br />
        <span class="text-upgrade text-grow-pulse">upgrade grow pulse</span><br />
        <span class="text-fire text-breathe">fire breathe</span><br />
        <span class="text-hexalon text-jitter">hexalon jitter</span> <span class="text-fire text-shimmer">fire shimmer</span><br />
        <span class="text-upgrade text-shimmer text-glow">upgrade shimmer glow</span><br />
        <span class="text-fire text-jitter-fast">fire jitter-fast</span> <span class="text-water text-jitter-fast">water jitter-fast</span><br />
        <span class="text-gradient-fire">gradient fire</span> <span class="text-cycle-fire">cycle fire</span><br />
        <span class="text-gradient-water">gradient water</span> <span class="text-cycle-water">cycle water</span><br />
        <span class="text-gradient-grove">gradient grove</span> <span class="text-cycle-grove">cycle grove</span><br />
        <span class="text-gradient-upgrade">gradient upgrade</span> <span class="text-cycle-upgrade">cycle upgrade</span><br />
        <span class="text-gradient-hexalon">gradient hexalon</span> <span class="text-cycle-hexalon">cycle hexalon</span><br />
        <span class="text-gradient-rainbow">gradient rainbow</span> <span class="text-cycle-rainbow">cycle rainbow</span><br />
        <span class="text-cycle-water text-wave text-glow">water wave</span> <span class="text-water text-wave-fast">water wave-fast</span><br />
        `,*/ 
        placement: 'Well met, stranger! I\'m Sir Wickworthy of the <span class="text-grove">Ancient Grove</span>. Come, join in the fight against Hexalon\'s <span class="text-fire text-jitter text-glow">evil flames</span>!', 
        complete: 'Indeed, you have come to our aid! I shall call you <span class="text-gradient-water">Swellcrest Waterlord!</span>' 
      },
      { 
        placement: 'The next wave approaches! Hurry, let\'s get our towers in place!', 
        complete: 'I shall spread word of your bravery, oh <span class="text-gradient-water">Wavecrest Mist-Sprayer!</span>' 
      },
      { 
        placement: 'Hexalon\'s fire lords are angered by our victories!', 
        complete: 'Success!! Perhaps my daughter Starseed will have a future on Hexalon after all!' 
      },
      { 
        placement: 'Did I mention I\'m a member of the Hexalon War Council? I will spread word of your bravery.', 
        complete: 'The War Council is bolstered by your bravery.' 
      },
      { 
        placement: 'Behold, <span class="text-fire">Arkavax, the Guardian</span> approaches! A fire lord of Hexalon! Let\'s make quick work of him, for Starseed awaits your help in the Silver City.', 
        complete: 'You\'ve saved the <span class="text-grove">Ancient Grove</span> and defeated Arkavax! Take these rewards for your service. I will alert the War Council of your deeds at once!', 
      },
    ]},
    2: { name: 'Shylen', title: 'The Skitterish',
    powers: [{
      type: 'fairydust',
      name: 'Fairydust',
      description: 'Spread tower strength is doubled.',
      params: { spreadStrengthMultiplier: 2.0 },
    }],
    bossWaveSpeech: 'My <span class="text-grove text-glow">Fairydust</span> causes spread towers to do double damage!',
    speechBubbles: [
      { 
        placement: 'Are you... here to help? The <span class="text-gradient-fire">furnaces of the deep</span> stir and my friends and I aren\'t safe...', 
        complete: 'You saved my nest! But... who are you?' 
      },
      { 
        placement: 'I still need help, if you can. The <span class="text-grove">Grove</span> where I live is still under attack!', 
        complete: 'The way you fend off the flames... I\'ve never seen anyone so good at it!' 
      },
      { 
        placement: 'Your <span class="text-gradient-upgrade">mechanical gizmos</span> are so strange to me...', 
        complete: 'My best friends Starseed and Finchly would love to meet you, would you be up for it?' 
      },
      { 
        placement: 'The <span class="text-fire text-jitter text-glow">flames</span> are returning again! My wings are so delicate! Please help!', 
        complete: 'I was ready to leave home until you arrived! Thank you!!!' 
      },
      { 
        placement: '<span class="text-fire text-jitter-fast">Faelith</span> approaches! No one has ever withstood her <span class="text-fire-cinder text-jitter text-glow">blasphemous fire</span>. Should we flee??', 
        complete: 'Hahaha, Goodbye Faelith! I hate you and now I never have to see you again! Take these rewards, <span class="text-gradient-water">water lord</span>, I don\'t need them.' 
      },
    ]},
    3: { name: 'Rashka', title: 'The Traveler',
    powers: [{
      type: 'seek-water',
      name: 'Seek Water',
      description: 'Water item spawn rates are doubled, and throws a random assortment of water buckets onto the map every 30 seconds.',
      firstInterval: 2,
      interval: 30,
      screenShake: false,
      soundMode: 'once',
      params: { waterItemSpawnMultiplier: 2.0 },
    }],
    bossWaveSpeech: 'I call <span class="text-water text-glow">Seek Water!</span>. Be quenched.',
    speechBubbles: [
      { 
        placement: 'You there - strange one. I\'m Rashka, an explorer, and I search for <span class="text-hexalon text-shimmer">dig sites</span>, which at the time being are threatened by <span class="text-fire text-jitter text-glow">fire</span>. Can I trust you?', 
        complete: 'You have skill. I have knowledge. Together we make a good team.' 
      },
      { 
        placement: 'I come from a learned family. You\'ll soon meet more of them.', 
        complete: 'Your <span class="text-gradient-upgrade">machinery</span> would impress my daughter Gaelwynn.' 
      },
      { 
        placement: 'Once I found an old artifact among these ruins. Am I boring you with my stories?', 
        complete: 'One member of my family I hope you never meet is my sister Direwitch, The Matriarch. I believe she resides in the Silver City.' 
      },
      { 
        placement: 'I told you about the <span class="text-hexalon text-shimmer">dig sites</span> I search for, right? If you find one, protect it from the fire so I can inspect it, please.', 
        complete: 'Just wanted to remind you that my biggest hobby is <span class="text-hexalon text-shimmer">dig sites</span>.' 
      },
      { 
        placement: 'Gah! The mighty <span class="text-fire text-jitter-fast">Ash</span> has been disturbed! He\'s an undead, ancient mad king resurrected by Vuul. Did I mention he is a <span class="text-fire-flame text-glow-pulse">fireball-thrower</span>!?', 
        complete: 'Ash to ash, as they say. Goodbye, <span class="text-wave text-cycle-water">water wielder</span>, and well done! By the way, my daughter Gaelwynn is an Alchemist. You really should meet her.' 
      },
    ]},
    4: { name: 'Jawn Jarly', title: 'The Confidant',
    powers: [{
      type: 'mirth',
      name: 'Mirth',
      description: 'Fire spread rates along paths decreased by 50%.',
      params: { pathFireSpreadMultiplier: 0.5 },
    }],
    bossWaveSpeech: '<span class="text-grove text-glow">Mirth</span> helps protect your paths!',
    speechBubbles: [
      { 
        placement: '\'Tis a beautiful day to be alive! The legendary Jawn Jarly, at your service. Let\'s make quick work of these pesky <span class="text-fire text-jitter text-glow">burning rocks</span>!', 
        complete: 'I will write a song about you!' 
      },
      { 
        placement: '"The wondrous <span class="text-wave text-cycle-water">wielder of water</span> wisely wets the world a \'burning, <br />Though wafting smoke doth <span class="text-cycle-fire text-wave">weave and whirl</span>, the water\'s ever churning!" Still working on it... "', 
        complete: 'How did you like my last tune? You didn\'t say anything...' 
      },
      { 
        placement: 'We need to lock in. As an advisor to the advisor of the War Council, I know a thing or two about fighting fire.', 
        complete: 'Oh the verses that will be written about our triumphs! They write themselves!' 
      },
      { 
        placement: '"If the sea was made of <span class="text-fire text-jitter text-glow">flames</span>, and fire made of <span class="text-water text-wave">water</span>,<br />Then burning logs would <span class="text-gradient-water text-glow">soothe</span> instead, and swimming would be <span class="text-fire-flame text-jitter text-glow">hotter</span>." Hmm, needs some finessing...', 
        complete: 'I\'ll take your silence as stunned amazement from hearing my quick wit.' 
      },
      { 
        placement: 'I knew it! <span class="text-fire text-jitter-fast">Jest</span>, my corrupted brother, has heard my verses! Karma\'s a bi.....t of a problem for me. Will <span class="text-grove text-glow-pulse">The Grove</span> exist 3 minutes from now? That\'s up to us!!', 
        complete: 'The songs that will be written about us, they\'re literally writing themselves faster than I can sing them! Quick - parchment, quill and ink! As a founder of the Bard\'s Guild, it is my duty to commemorate such deeds in verse.' 
      },
    ]},
    5: { name: 'Starseed', title: 'The Sower',
    powers: [{
      type: 'seed-sower',
      name: 'Seed Sower',
      description: 'The Ancient Grove takes 75% less fire damage.',
      params: { townFireDamageMultiplier: 0.25 },
    }],
    bossWaveSpeech: '<span class="text-grove text-glow">Seed Sowers</span> help protect the Grove!',
    speechBubbles: [
      { 
        placement: 'Welcome to the <span class="text-glow-pulse">Silver City</span>! My father Sir Wickworthy has sent word of your skill. <span class="text-fire-blaze text-glow-pulse">Blazes</span> have been spotted, in addition to <span class="text-fire-flame text-glow-pulse">flames</span> and <span class="text-fire-cinder text-glow-pulse">cinders</span>. We don\'t have time for foolish songs, we must fight NOW!', 
        complete: 'They say I\'m just a girl, but they can call me a 500 pound underdweller for all I care. Come on, we have work to do!' 
      },
      { 
        placement: 'You stop the fire, I\'ll plan the trees. We make a good team.', 
        complete: 'I spoke to Shylen who lives in the Mesa, and she said you made quick work of my mother Faelith\'s onslaught!' 
      },
      { 
        placement: 'Sigh..... the <span class="text-fire-flame text-glow-pulse">flames</span> never cease. I\'ll fight day and night if I have to. <span class="text-grove text-glow-pulse">The Grove</span> will prevail!', 
        complete: 'I think you and I are the only ones who really get how bad things are. We can trust each other.' 
      },
      { 
        placement: 'There\'s a powerful sorceress that roams this city. We call her <span class="text-fire-cinder text-shimmer">The Matriarch</span>, but her true name is <span class="text-fire text-jitter text-glow">Direwitch</span>.', 
        complete: 'The Silver City rests easy for another night.' 
      },
      { 
        placement: '<span class="text-fire text-glow text-jitter-fast">The Matriarch!</span> Watch out! None other than Rashka\'s estranged sister herself!', 
        complete: 'Beyond the <span class="text-glow-pulse">Silver City</span> is a barren desert. Go, they need you now!' 
      },
    ]},
    6: { name: 'Leelia', title: 'The Dancer',
    powers: [{
      type: 'twirling',
      name: 'Twirling',
      description: 'Rain tower strength is doubled.',
      params: { rainTowerPowerMultiplier: 2.0 },
    }],
    bossWaveSpeech: 'With <span class="text-cycle-rainbow">Twirling</span> favor, your rain towers do double damage!',
    speechBubbles: [
      { 
        placement: 'The High Desert is a barren place. I like to think I liven it up.', 
        complete: 'I know you want to watch me dance. Go ahead...' 
      },
      { 
        placement: 'You\'ve heard of the Bard\'s Guild? If you\'ve met Jawn Jarly, my father, then I\'m guessing you have.', 
        complete: 'There are four of us in the guild, including my sister Jazel, and the founder Finchly, the ancient song bird.' 
      },
      { 
        placement: 'Speaking of my family, have you heard of my brother, the <span class="text-fire text-shimmer">lord of hexes</span>? Watch out for him. He wanders the desert looking for trouble.', 
        complete: 'The Bard\'s Guild is meant to encourage those who battle the <span class="text-fire-flame">unceasing flames</span>. That includes you!' 
      },
      { 
        placement: 'Have you liked my dancing? It\'s true what they say: "no one can twirl like a Bard\'s Guild girl!"', 
        complete: 'Come, join me in my leaping dance of victory!' 
      },
      { 
        placement: 'It is my brother, the one I warned you about. He is <span class="text-gradient-fire text-jitter text-glow">Vexxor</span>, and he is the <span class="text-fire text-glow-pulse">lord of hexes</span>. His fire can surround you!', 
        complete: 'My brother is defeated! Tonight we will celebrate in your honor! Oh, and do let me know if you ever find my sister, Jazel, lost all these years in the Halls of Madness.' 
      },
    ]},
    7: { name: 'Rendwhisp', title: 'The Brilliant',
    powers: [{
      type: 'flight',
      name: 'Flight',
      description: 'Bomber tower strength is doubled.',
      params: { bomberDamageMultiplier: 2.0 },
    }],
    bossWaveSpeech: 'My <span class="text-shimmer text-water">Flight</span> causes bomber towers to do double damage!',
    speechBubbles: [
      { 
        placement: 'This is the high fortress of <span class="text-shimmer text-water">Cloudband!</span> How did you get up here?', 
        complete: 'Ha! You were considering asking me for a ride, weren\'t you?' 
      },
      { 
        placement: 'The answer is "no". I have one rider, and he\'s more of a hero than you\'ll ever be.', 
        complete: 'You may yet meet my rider. He spends his days in the Golden City. Ael is his name.' 
      },
      { 
        placement: 'This place was once a thriving <span class="text-water text-shimmer">city in the sky</span>. Now its inhabitants have fled to safer ground below.', 
        complete: 'Can you imagine the audacity of the fire lords, to ruin such a majestic stronghold?' 
      },
      { 
        placement: '<span class="text-fire-blaze text-shimmer text-glow">Blazes</span> will soon outnumber <span class="text-fire-flame text-shimmer text-glow">Flames</span>. Empty dwellings will soon outnumber the inhabited.', 
        complete: 'I\'m sorry if my doomsaying troubles you, but I only speak the truth.' 
      },
      { 
        placement: 'Behold, <span class="text-fire text-jitter-fast text-glow">Skyfury!</span> Unfortunately he is my kin, ashamed as I may be. Careful, he has learned to <span class="text-fire text-glow-pulse">breathe fire!</span>', 
        complete: 'Skyfury\'s shadow darkens Cloudband no longer! When you meet Ael, tell him about our victory. Make sure you mention me, of course.' 
      },
    ]},
    8: { name: 'Hothymar', title: 'The Ranger',
    powers: [{
      type: 'suppression',
      name: 'Suppression',
      description: 'Suppression bombs do quad damage, and throws suppression bombs onto the map every 30 seconds.',
      firstInterval: 2,
      interval: 30,
      screenShake: false,
      soundMode: 'once',
      params: { suppressionBombDamageMultiplier: 4 },
    }],
    bossWaveSpeech: 'With the power of <span class="text-water text-glow">Suppression</span> your suppression bombs do quad damage!',
    speechBubbles: [
      { 
        placement: 'Hey, over here! You the one I\'ve been hearing the rumors about? What\'s that? My hair? Yeah it\'s <span class="text-gradient-grove">green</span>. Pretty hot, I know.', 
        complete: 'You know who loves my gorgeous locks? My wife, Gaelwynn. She\'s the smartest person I\'ve ever met.' 
      },
      { 
        placement: 'OK so you should know that once you get past these gates, there\'s no going back.', 
        complete: 'Whoa, nice work back there!!!' 
      },
      { 
        placement: 'Come on, we gotta get past these gates already!', 
        complete: 'Just look at us! Absolutely DESTROYING these fires!' 
      },
      { 
        placement: 'Ugh, I\'m so annoyed. There\'s this <span class="text-upgrade text-shimmer text-glow">magical monster</span> guarding the gates. Come on, we can outsmart her.', 
        complete: 'Yes! Never a doubt!' 
      },
      { 
        placement: 'There she is, <span class="text-fire text-jitter-fast text-glow">Mytherios</span>. I knew she\'d show up. And she is NOT HAPPY.', 
        complete: 'Let\'s goooooooo!!! I think my wife is on assignment over in <span class="text-cycle-upgrade">Blight Valley,</span> by the way. Keep going down this road and you\'ll find her soon enough. She\'s amazing.' 
      },
    ]},
    9: { name: 'Finchly', title: 'The Bard',
    powers: [{
      type: 'singing',
      name: 'Singing',
      description: 'Spread resistance increased by 50%.',
      params: { fireSpreadResistanceMultiplier: 0.5 },
    }],
    bossWaveSpeech: 'My <span class="text-cycle-rainbow">Singing</span> slows the spread of flames!',
    speechBubbles: [
      { 
        placement: 'Well met, friend! <span class="text-gradient-fire">Tanglevale</span> is no better a place than any you have visited. The fire here is... <span class="text-jitter text-fire-firestorm text-glow">haunted.</span>', 
        complete: 'Don\'t walk on the graves! It\'s bad luck.' 
      },
      { 
        placement: 'I just so happen to be the founder of the Bard\'s Guild. Heard of it? I\'m sure you have if you\'ve ever crossed paths with a Mr. Jarly... Jawn Jarly.', 
        complete: 'A wonderful performance of <span class="text-water text-wave-fast">water wielding!</span> I shall craft a lyric! Turn around, I can\'t do it while you\'re watching...' 
      },
      { 
        placement: '"After the embers have<br />burned and extinguished,<br />The brave one who doused them<br />will rise, much distinguished!"', 
        complete: 'Jarly would tell you he tought me everything he knows. It\'s actually the opposite.' 
      },
      { 
        placement: '"Firestorms of Hexalon<br />will burn for an age<br />Unless they\'re stamped out<br />by the brave <span class="text-wave text-cycle-water">water mage!</span>"', 
        complete: 'You\'re feeling much braver now that you\'ve heard me sing, aren\'t you? It happens.' 
      },
      { 
        placement: '<span class="text-fire text-jitter-fast text-glow">Greeves</span> is upon us! His lantern ever guiding him towards the <span class="text-gradient-grove">Grove</span>... so he can <span class="text-jitter-fast text-fire-firestorm text-uppercase">destroy</span> it!', 
        complete: 'I never told you, but my friends Shylen and Starseed are two of your biggest fans. I didn\'t want you to get a big head, but that was wrong of me. You should know.' 
      },
    ]},
    10: { name: 'Gaelwynn', title: 'The Alchemist',
    powers: [{
      type: 'safety',
      name: 'Safety',
      description: 'Fire resistance increased by 50%.',
      params: { fireDamageResistanceMultiplier: 0.5 },
      requiresMetaUnlock: 'fire_resistance',
      whenMetaLocked: {
        description: 'vortexes spawn twice as often but move half as fast (including fast vortexes).',
        params: { vortexSpawnChanceMultiplier: 2, vortexMoveSpeedMultiplier: 0.5 },
        bossWaveSpeech: '<span class="text-gradient-rainbow">Safety</span> aids you in dealing with vortexes!',
      },
    }],
    bossWaveSpeech: '<span class="text-gradient-rainbow">Safety</span> reduces the harm of fire!',
    speechBubbles: [
      { 
        placement: 'You\'ve come. Did my father Rashka send you? Or perhaps my beloved Hothymar?', 
        complete: 'I\'ve delved into the old tomes, looking for magic that can help against the fire.' 
      },
      { 
        placement: 'I\'ve run many experiments on the fire. Vortex spawning and movement is of particular interest to me.', 
        complete: 'Toss me one of those vials over there. I want to try something.' 
      },
      { 
        placement: 'There used to be a great system of aqueducts in this valley. Hardly any water flows through them now.', 
        complete: 'I miss the days when Hothymar and I worked together.' 
      },
      { 
        placement: 'You\'d like Hothymar. Or have you already crossed paths?', 
        complete: 'Unfortunately the undead creatures are taking notice of our work here.' 
      },
      { 
        placement: 'Chief among the undead is <span class="text-fire text-jitter-fast text-glow">Vuul</span>. He serves the Demon of Allfire. It\'s time to put our skills to the test.', 
        complete: 'I will use all that we have learned about these vortices to continue the fight. Farewell!' 
      },
    ]},
    11: { name: 'Lord Finstable', title: 'The Upright',
    powers: [{
      type: 'windfall',
      name: 'Windfall',
      description: 'Gifts of the Grove spawn twice as often, and throws a random assortment of gifts of the grove onto the map every 30 seconds.',
      firstInterval: 2,
      interval: 30,
      screenShake: false,
      soundMode: 'once',
      params: { mysteryItemSpawnMultiplier: 2 },
    }],
    bossWaveSpeech: '<span class="text-grove text-glow">Windfall</span> causes more Gifts of the Grove to appear!',
    speechBubbles: [
      { 
        placement: 'From the Valley, are you? Nothing but doom and sabatoge \'round these parts. Here, we battle mighty <span class="text-cycle text-fire-inferno text-breathe text-glow">Infernos!</span>', 
        complete: 'I didn\'t expect you to survive the night.' 
      },
      { 
        placement: 'I don\'t have time for small talk. Are you on my side or not?', 
        complete: 'Impressive. The War Council is in need of aid. Interested?' 
      },
      { 
        placement: 'Prove your worth. Rally against the <span class="text-cycle text-fire-inferno text-glow">Infernos</span> from the deep, and show that you are a true wielder of water. A True Knight.', 
        complete: 'The council approves of you.' 
      },
      { 
        placement: 'It\'s been decided that you are to be knighted, but that won\'t matter if the powerful monster that lurks these lands gets the best of us.', 
        complete: 'As brilliant a performance as the shimmer on my sword.' 
      },
      { 
        placement: 'Hark! The beast originally corrupted by Vuul! His name... <span class="text-fire text-jitter-fast text-glow">Galgathorn</span>, and his power has surpassed that of his corruptor.', 
        complete: 'I would celebrate, but the fight is never over. You are a brave <span class="text-glow-pulse">Knight</span>, it is true. The War Council could use you permanently, if you should accept the invitation.' 
      },
    ]},
    12: { name: 'Ael', title: 'The Lost',
    powers: [{
      type: 'muster',
      name: 'Muster',
      description: 'Pulsing tower strength is doubled.',
      params: { pulsingTowerPowerMultiplier: 2.0 },
    }],
    bossWaveSpeech: '<span class="text-glow-pulse">Muster</span> strengthens your pulsing towers!',
    speechBubbles: [
      { 
        placement: 'Hey there! Have you seen my mount? I need to find my way back. His name is Rendwhisp. Last I heard he was fighting the fires in Cloudband...', 
        complete: 'What day is it? What YEAR is it? I\'m so lost.' 
      },
      { 
        placement: 'I honestly don\'t even remember the last time I talked to someone.', 
        complete: 'If only I had my mount, we would ride together above the flames.' 
      },
      { 
        placement: 'Man, I can hardly find the Grove among these twisted corridors and gulches...', 
        complete: 'This is ridiculous. I can\'t die, I\'ve got so much life left!' 
      },
      { 
        placement: 'If we make it out you HAVE to meet my older twin siblings, Calistys and Dornthyr.', 
        complete: 'WHOA that last fight was EPIC! Did you see those vortexes??' 
      },
      { 
        placement: '<span class="text-fire text-jitter-fast text-glow">Hellfang!</span> His splendor is... breathtaking... terrifying...', 
        complete: 'Heck yeah, they don\'t even know what hit \'em! <span class="text-upgrade text-wave">Let\'s goooooooooooo</span>' 
      },
    ]},
    13: { name: 'Dornthyr', title: 'The Wise',
    powers: [{
      type: 'blessing-of-stonekeep',
      name: 'The Blessing of Stonekeep',
      description: 'Permanent power-ups are 50% more effective.',
      params: { permanentPowerUpEffectMultiplier: 1.5 },
    }],
    bossWaveSpeech: 'The <span class="text-glow-pulse">Blessing of Stonekeep</span> strengthens all your permanent power-ups!',
    speechBubbles: [
      { 
        placement: 'Welcome to <span class="text-glow-pulse">Stonekeep</span>, beyond the haunted lands, past the Gates of Mytherios, and through the Golden City. What\'s left of it, anyway.', 
        complete: 'Eh, what\'s that? You survived the night? Good for you.' 
      },
      { 
        placement: 'The foundations of this keep have been burning so long I honestly hardly care anymore.', 
        complete: 'The <span class="text-fire text-glow">One Who Gazes</span> has taken notice of you, by the way.' 
      },
      { 
        placement: 'As chief advisor to the War Council I have tried to convince them that this is all pointless.', 
        complete: 'Just received word from Ael, my younger brother. He vouches for you.' 
      },
      { 
        placement: 'My twin sister Calistys is much more of an optimist than I am. Maybe you\'ll like her better when you meet her.', 
        complete: 'Great. Good job. That\'s fine work.' 
      },
      { 
        placement: '<span class="text-fire text-jitter-fast text-glow">The Serpentress</span> has been sighted! Do not be tricked by her gaze, she means only to ensnare you with her <span class="text-gradient-fire">evil fire.</span>', 
        complete: 'Take these many rewards, and proceed with caution. Say hello to my sister when you eventually arrive at the Infernal Forge.' 
      },
    ]},
    14: { name: 'Burlybear', title: 'The Meek',
    powers: [{
      type: 'luck',
      name: 'Luck',
      description: 'Rare spawns are twice as likely.',
      params: { rareSpawnMultiplier: 2.0 },
    }],
    bossWaveSpeech: 'My <span class="text-grove text-glow">Luck</span> helps you find more rare items!',
    speechBubbles: [
      { 
        placement: 'You\'re human by the looks of it, eh? I\'ll take your opposable thumbs as a "yes". The <span class="text-cycle text-fire-inferno text-glow text-uppercase">Infernos</span> are spreading. Are you gonna do something about it?', 
        complete: 'Well, that definitely counts as something...' 
      },
      { 
        placement: 'They don\'t like me around here. Why? I mean, look at me. They probably think I want to eat them!', 
        complete: '<span class="text-gradient-grove">The Ancient Grove</span> holds for another night.' 
      },
      { 
        placement: 'If you need me, I\'ll be hibernating. Also, if you see Sprigget, my best good friend, tell him I\'ll be awake by next Tuesday.', 
        complete: '*Yaaaaaawn* - sorry, I\'m not bored of you, I just need a.... *yawn*... nap... zzzzzzzzz.....' 
      },
      { 
        placement: 'I\'ve tried to keep these <br /><span class="text-gradient-fire text-breathe">spreading flames</span> at bay, but I can only do so much when I\'m actually awake, which is at least an hour a week.', 
        complete: 'Tomorrow will either be a day of ruin, or a day of rejoicing...' 
      },
      { 
        placement: 'The great <span class="text-fire text-jitter-fast text-glow">Behemoth</span>! One of the few beings on <span class="text-hexalon">Hexalon</span> more powerful than me. I\'ve seen his fire wielding before, it tends to collapse inward towards the <span class="text-gradient-grove">Grove.</span>', 
        complete: 'Finally. I\'ve been waiting my whole life for someone like you to save my lands. Now I can take an extra long nap!' 
      },
    ]},
    15: { name: 'Jazel', title: 'The Lost',
    powers: [{
      type: 'bolster',
      name: 'Bolster',
      description: 'Perimeter tower strength is doubled.',
      params: { perimeterTowerPowerMultiplier: 2.0 },
      requiresMetaUnlock: 'perimeter_tower',
      whenMetaLocked: {
        description: 'Pulsing towers activate twice as fast.',
        params: { pulsingAttackIntervalScale: 0.5 },
        bossWaveSpeech: '<span class="text-water text-wave">Bolster</span> increases the speed of your pulsing towers!',
      },
    }],
    bossWaveSpeech: '<span class="text-water text-wave">Bolster</span> strengthens your perimeter towers!',
    speechBubbles: [
      { 
        placement: 'Hello! Aren\'t you an odd one! First time visiting the <span class="text-gradient-upgrade test-wave">winding halls</span>? ', 
        complete: 'Be careful, it\'s really easy to get lost in here. And everything echoes forever.' 
      },
      { 
        placement: 'Don\'t tell my dad, but I kind of don\'t mind the heat from the fire. Better than being cold!', 
        complete: 'Who\'s my father? Why, Jawn Jarly, of course! The one and only!' 
      },
      { 
        placement: 'So, you\'ve met my dad, huh? What did you think of his music?', 
        complete: 'What\'s that - you\'re concerned about me? Don\'t be! I can take care of myself.' 
      },
      { 
        placement: 'And you\'ve met my sister, Leelia, the dancer? She\'s my hero!!', 
        complete: 'Flames or not, I don\'t really care. They\'ve never even gotten close to me before.' 
      },
      { 
        placement: 'OK, I was afraid of this. <span class="text-fire text-jitter-fast text-glow">Qlaxxis</span>, the <span class="text-gradient-rainbow text-jitter-fast text-glow">Colorful!</span> He\'s more annoying to me than anything else. Let\'s go! I play, you fight!', 
        complete: 'Good riddance! So annoying. Thanks for the help! See ya!' 
      },
    ]},
    16: { name: 'Sprigget', title: 'The Gem Holder',
    powers: [{
      type: 'punch',
      name: 'Punch',
      description: 'Charge tower power is doubled.',
      params: { chargeTowerPowerMultiplier: 2.0 },
      requiresMetaUnlock: 'charge_tower',
      whenMetaLocked: {
        description: 'Bomber towers activate twice as fast.',
        params: { bomberAttackIntervalScale: 0.5 },
        bossWaveSpeech: '<span class="text-gradient-upgrade">Punch!</span> Sprigget makes bomber towers faster!',
      },
    }],
    bossWaveSpeech: '<span class="text-gradient-upgrade">Punch!</span> Sprigget makes charge towers stronger!',
    speechBubbles: [
      { 
        placement: 'Sprigget runs fast! Nothing catches Sprigget! Deep in the earth, Sprigget found a shiny stone!', 
        complete: 'Sprigget can show you hiding spots!' 
      },
      { 
        placement: 'The <span class="text-cycle-grove">green gem of vigor</span> in Sprigget\'s forehead! It\'s Sprigget\'s special power source! Sprigget gets energy from it!', 
        complete: 'The gateway to the deep is open! Sprigget can show you the way!' 
      },
      { 
        placement: 'Large rock monsters are always mean to Sprigget! Watch out, run away when you see them!', 
        complete: 'More rewards for you! Here, have \'em!' 
      },
      { 
        placement: 'Sprigget can outrun <span class="text-cycle text-fire-inferno text-glow">Infernos!</span> Can you?', 
        complete: 'Sprigget hears stomping in the distance!' 
      },
      { 
        placement: '<span class="text-fire text-jitter-fast text-glow">Crug</span> doesn\'t like Sprigget! He says Sprigget plays too much! Watch out, he has <span class="text-fire-firestorm text-jitter text-glow text-uppercase">Meteor Strikes!</span>', 
        complete: 'Sprigget\'s <span class="text-gradient-grove">Grove</span> is safe! Sprigget can find more shiny stones! Sprigget knows all the best hiding spots for them!' 
      },
    ]},
    17: { name: 'Shalinara', title: 'The Princess',
    powers: [{
      type: 'favor',
      name: 'Favor',
      description: 'Temporary power-up spawn rate is doubled, and throws a random assortment of temporary power-ups onto the map every 30 seconds.',
      firstInterval: 2,
      interval: 30,
      screenShake: false,
      soundMode: 'once',
      params: { tempPowerUpSpawnMultiplier: 2.0 },
    }],
    bossWaveSpeech: '<span class="text-water text-wave">Favor</span> helps you find more temporary power-ups!',
    speechBubbles: [
      { 
        placement: 'Do be careful, that <span class="text-fire-cataclysm text-glow-pulse">purple fire</span> scorches everything. Come on, let\'s fight it together!', 
        complete: 'Vuul has cursed all water beings on Hexalon, including me.' 
      },
      { 
        placement: 'This whole place is taken over by mindless creatures of the deep. And I don\'t think it has a bottom...', 
        complete: 'How deep does this place actually go??' 
      },
      { 
        placement: 'Come on, come on! Look! Cataclysms are everywhere!', 
        complete: 'The Blind Abyss, they call this place. I hate it.' 
      },
      { 
        placement: 'If only I had another chance to face Vuul, I\'d take it. His curse remains on all the waterfolk of Hexalon.', 
        complete: 'There are a few tunnels over to the left I have yet to explore. Coming?' 
      },
      { 
        placement: '<span class="text-fire text-jitter-fast text-glow">The Underdweller</span> must have heard our voices! Watch out, their <span class="text-gradient-fire">fire</span> consumes EVERYTHING!', 
        complete: 'Yeah!!! Let\'s gooooo! The way we destroyed those <span class="text-fire-cataclysm text-glow-pulse">cataclysms</span> with our power ups was epic!' 
      },
    ]},
    18: { name: 'Calistys', title: 'The Unshakable',
    powers: [{
      type: 'sentry',
      name: 'Sentry',
      description: 'Sentinel towers attack twice as fast.',
      params: { sentinelAttackIntervalScale: 0.5 },
      requiresMetaUnlock: 'sentinel_tower',
      whenMetaLocked: {
        description: 'All applied shield amounts are tripled, and throws extra shields onto the map every 30 seconds.',
        params: { shieldHealthMultiplier: 3 },
        firstInterval: 2,
        interval: 30,
        screenShake: false,
        soundMode: 'once',
        bossWaveSpeech: '<span class="text-grove text-glow">Sentry</span> triples the strength of shields when you apply them!',
      },
    }],
    bossWaveSpeech: '<span class="text-grove text-glow">Sentry</span> doubles the speed of your sentinel towers!',
    speechBubbles: [
      { 
        placement: 'Hail, strange one! My name is Calistys. We must waist no time. Do you see those plains in the distance? They lead to the <span class="text-fire-cataclysm text-grow-pulse">Infernal Forge</span>.', 
        complete: 'Well fought. I can see immense light coming from within you.' 
      },
      { 
        placement: 'My fellow War Council members say these lands are beyond saving. I disagree.', 
        complete: 'You have already demonstrated the War Council\'s blind spot: your strength and virtue.' 
      },
      { 
        placement: 'There is a <span class="text-gradient-hexalon text-glow">powerful demon</span> that has controlled the Infernal Forge for a thousand years. He is the creator of the Molten Seal.', 
        complete: 'You provoke powers that I hope you\'re prepared to face...' 
      },
      { 
        placement: 'My twin brother Dornthyr prophesied that the creator of the Molten Seal would be the doom of us all. Prove him wrong.', 
        complete: 'Your strength is undeniable. My brother is a pessimist.' 
      },
      { 
        placement: 'There! The <span class="text-fire text-jitter-fast text-uppercase text-glow">Arch Demon</span>, immortal captain and the King of Flame\'s right-hand! Let\'s at least deal a stunning blow...', 
        complete: 'Even immortal beings can be defeated! You have done it. Now the true test begins. May the light of Hexalon go with you.' 
      },
    ]},
    19: { name: 'Mareveth', title: 'The Highborn',
    powers: [{
      type: 'wisdom',
      name: 'Wisdom',
      description: 'All XP collected is tripled.',
      params: { xpGainMultiplier: 3 },
    }],
    bossWaveSpeech: '<span class="text-water text-wave">Wisdom</span> triples your XP!',
    speechBubbles: [
      { 
        placement: 'Divert your eyes, if you must. My beauty is blinding, and reserved only for the <span class="text-water text-wave text-glow">queen of the sea</span>.', 
        complete: 'Please help me find my queen! I think she\'s locked beyond the <span class="text-fire-blaze text-shimmer text-uppercase">Hellgate</span>!' 
      },
      { 
        placement: '<span class="text-gradient-water text-glow">Queen Ardent</span> is the name of my queen. She\'s a Sea Being, like me. But the sea has been evaporating for a long time.', 
        complete: 'Come, Queen Ardent needs our aid! The waterfolk must help each other!' 
      },
      { 
        placement: 'Quicken your pace! We must fight through this Hellgate before it\'s too late!', 
        complete: 'Listen! I think I hear Queen Ardent\'s call from the demon world beyond...' 
      },
      { 
        placement: 'The legions of fire demons watch us from the other side. They will not let us pass.', 
        complete: 'Are you sure you\'re not high-born yourself?' 
      },
      { 
        placement: '<span class="text-fire text-jitter-fast text-glow">Thrasp</span> is the wiliest of all foes. Ever pursuing the <span class="text-gradient-fire text-glow">secret art of the flame</span>. Do not tarry! Destroy him!', 
        complete: 'Now I can cross the <span class="text-fire-blaze text-shimmer text-uppercase">Hellgate</span> threshold and find my <span class="text-water text-wave">queen!</span> Come with me!' 
      },
    ]},
    20: { name: 'Queen Ardent', title: 'The Enthroned',
    powers: [{
      type: 'longevity',
      name: 'Longevity',
      description: 'All temporary power-ups last 15s longer.',
      params: { tempPowerUpBonusDurationSec: 15 },
    }],
    bossWaveSpeech: '<span class="text-water text-glow">Longevity</span> extends your temporary power-ups!',
    speechBubbles: [
      { 
        placement: 'You have come to the world beyond the <span class="text-fire-blaze text-shimmer text-uppercase">Hellgate</span>. Did Mareveth send you?', 
        complete: 'Careful, it\'s easy to get lost in this cursed city.' 
      },
      { 
        placement: 'I must prepare you for what\'s ahead. The <span class="text-fire text-jitter-fast text-glow">Demon of Allfire</span> awaits you. He watches, silently, waiting for the moment to strike.', 
        complete: 'I annoint you hand of the queen.' 
      },
      { 
        placement: 'You remind me of someone... the way you wield and control the water...', 
        complete: 'I remember who you remind me of... my younger self, before such doom was upon us.' 
      },
      { 
        placement: 'The <span class="text-cycle-fire text-glow">demon</span> watches. He lurks in the shadows, knowing things that happen before they do.', 
        complete: 'The demon wants my sceptre. I will not relinquish it.' 
      },
      { 
        placement: 'The <span class="text-fire text-jitter-fast text-uppercase text-glow">Demon of Allfire</span> wields the power of Legion. He is the source of power for all the other fire lords. If he can be defeated, the tides might just turn.', 
        complete: 'Do not take your rest just yet, for there is a power that exceeds that of even the demons: <br /><span class="text-fire-cataclysm text-breathe text-glow">dragon fire</span>' 
      },
    ]},
    21: { name: 'Frostwing', title: 'The Cold',
    powers: [{
      type: 'fortune',
      name: 'Fortune',
      description: 'All money collected on the map is tripled, and throws extra money onto the map every 30 seconds.',
      firstInterval: 2,
      interval: 30,
      screenShake: false,
      soundMode: 'once',
      params: { mapCurrencyMultiplier: 3 },
    }],
    bossWaveSpeech: '<span class="text-cycle-water text-shimmer">Fortune</span> triples all money collected on the map!',
    speechBubbles: [
      { 
        placement: 'You shouldn\'t be here. The <span class="text-fire-cataclysm text-shimmer text-uppercase">Altar of Cataclysm</span> is not meant for mortals.', 
        complete: 'I don\'t need your help, if that\'s what you think. Powerful water beings like myself are immune to the flames.' 
      },
      { 
        placement: 'You\'re still here. How have you not met your fate yet? Small, weak mortal... you should be ash by now.', 
        complete: 'How are you not burnt? You must be made of stone...' 
      },
      { 
        placement: 'You were saying something about the War Council? I have no interest in such things.', 
        complete: 'Seek no well wishes or congratulations from me.' 
      },
      { 
        placement: 'Oh, you found some treasure? Go ahead and put it on top of the pile over there. Maybe you\'re rather useful after all.', 
        complete: 'I wouldn\'t get too close to those fire spawners if I were you.' 
      },
      { 
        placement: '<span class="text-fire text-jitter-fast text-glow text-uppercase">Deathwing</span> approaches from above. Run. Now. Or you will be buried in your own ashes.', 
        complete: 'This altar is now mine to protect. You must leave, while you\'re still in my favor.' 
      },
    ]},
    22: { name: 'Grove Incarnate', title: 'The Living',
    speechBubbles: [
      { 
        placement: 'I am the <span class="text-gradient-grove text-glow">Spirit of the Grove</span>, the first to awaken, and the defender of Hexalon. Every Ancient Grove is connected to me.', 
        complete: 'My singed branches and scorched limbs need respite.' 
      },
      { 
        placement: 'I have watched you from The Meadows, to Tanglevale, to The Hellgate. It has all led you to this place: <span class="text-fire-inferno text-glow text-uppercase text-shimmer">Eternalfire</span>.', 
        complete: 'The rumors are true. Indeed, you are the chosen one.' 
      },
      { 
        placement: 'Though my leaves are withering, my roots hold firm. They go deep into the core of Hexalon.', 
        complete: 'Your strength now exceeds even the fiercest of the fire lords.' 
      },
      { 
        placement: '<span class="text-fire-inferno text-glow text-uppercase text-shimmer">Eternalfire</span> may never fully cease to burn. Many creatures, large and small, have come to <span class="text-cycle-grove text-glow">The Last Grove</span> to seek refuge from the flames.', 
        complete: 'Take hold of your destiny, and save <span class="text-cycle-grove text-glow">The Last Grove</span> from certain doom.' 
      },
      { 
        placement: 'It is as I have feared. The <span class="text-fire text-glow text-uppercase">ultimate evil</span> has awakened, stirred by our mettling. The <span class="text-fire-inferno text-glow text-jitter-fast text-uppercase">King of Flame</span>, the <span class="text-fire-cataclysm text-glow-pulse text-uppercase">Uncreated</span>. There is no escape.', 
        complete: 'It... it cannot be... the <span class="text-fire-inferno text-glow text-jitter-fast text-uppercase">King of Flame</span> was thought to be impervious to any devices, natural or magic. You have actually found a way to hurt him!' 
      },
    ]},
    23: { name: 'Grove Incarnate', title: 'The Living', speechBubbles: [
      { 
        placement: 'We have much work to do. We have discovered that the King of Flame is not invincible. Now, we make him pay for his crimes against this world.', 
        complete: 'Good. Gooooooood.' 
      },
      { 
        placement: 'We muster ancient powers that exist only in distant memories of the oldest beings.', 
        complete: 'Green. Trees. Water. We fight to restore Hexalon to its natural order!' 
      },
      { 
        placement: 'Come, young engineer of the liquid of life. You and I shall suprise our foes!', 
        complete: 'I live. WE live!' 
      },
      { 
        placement: 'Prove to me that you can defeat the King of Flame a second time, and I will tell you the tale of Hexalon\'s first age.', 
        complete: 'I predict victory.' 
      },
      { 
        placement: 'Remember, you skills are unmached. Do not dwell on the face of evil, lest you become paralyzed by fear, as so many before you have.', 
        complete: 'We sojourn together through these desolate lands! Take shade under my many branches and listen to my story...'
      },
    ]},
    24: { name: 'Grove Incarnate', title: 'The Living', speechBubbles: [
      { 
        placement: 'You have earned the right to hear the tale of Hexalon\'s first age. It was a time of peace and prosperity. The trees were tall and the water was clean. The people were happy and fire was merely a tool for cooking and warmth.', 
        complete: 'A majestic showing. Inspiring.' 
      },
      { 
        placement: 'During the first age, our lands were fertile and our kingdoms strong. We were a peaceful world, and we were content.', 
        complete: 'Expertly done.' 
      },
      { 
        placement: 'A thousand years ago the first signs of strange fire began to appear. Rumors started to swirl from The High Desert to Tanglevale. An evil presence was stirring...', 
        complete: 'A master class in quenching the flame.' 
      },
      { 
        placement: 'At first they were only rumors, but soon the flames could not be ignored. They spread quickly, and soon all of Hexalon was ablaze.', 
        complete: 'Well done, water wielder.' 
      },
      { 
        placement: 'Careful, The King of Flame has returned a third time! I\'ll finish the tale if you find a way to survive this onslaught.', 
        complete: 'Brilliant! I did not want the story to be over yet...' 
      },
    ]},
    25: { name: 'Grove Incarnate', title: 'The Living', speechBubbles: [
      { 
        placement: 'Fire is a natural element, one that should be harnessed and used for good. It is not a weapon to be used against the innocent.', 
        complete: 'We discovered something interesting emmanating directly from the core of Hexalon...' 
      },
      { 
        placement: '...A group of beings that have been quietly building their strength over untold eons.', 
        complete: 'The beings we found are alien to our world, and we know not their provenance...' 
      },
      { 
        placement: '...What we do know is that they are firelords, able to harness the power of the core itself.', 
        complete: 'Your rewards are well deserved.' 
      },
      { 
        placement: 'It was <span class="text-shimmer text-water">Rendwhisp</span> who first saw them, from his patrols high in the skies above Cloudband.', 
        complete: 'Another onslought squelched!' 
      },
      { 
        placement: 'By now you must have realized that The King of Flame&mdash;self-proclaimed, mind you&mdash; is in fact unstoppable. At least, that is our working theory. We have yet to find a way to permanently hurt him.', 
        complete: 'Fantastic work, you have earned the privelege of hearing another chapter of our tale...' 
      },
    ]},
    26: { name: 'Grove Incarnate', title: 'The Living', speechBubbles: [
      { 
        placement: 'I noticed in the last wave that The King of Flame\'s source of power seems to be connected to the core of Hexalon itself. Interesting...', 
        complete: 'Anyway, where was I? Oh yes, Rendwhisp\'s discovery...' 
      },
      { 
        placement: '...A fleeting sight, but enough to confirm our suspicions. The deepest part of Hexalon that us free folk have ever seen is called Earthroot. I believe you\'ve been there before.', 
        complete: 'Beyond Earthroot lies realms we\'ve never even imagined...' 
      },
      { 
        placement: '...The deepest parts of Hexalon are the realms of the firelords, and we believe they developed secret arts to harness the power of the core itself.', 
        complete: 'Just a moment, I must interrupt my own story...' 
      },
      { 
        placement: '...I now realize that the path to defeating the King of Flame might be even more <span class="text-fire text-glow text-uppercase">perilous</span> than I first thought.', 
        complete: 'I will explain my latest revelation in a moment, but first...' 
      },
      { 
        placement: '...Your fifth battle against the ultimate firelord has come. Make the free folk proud.', 
        complete: 'Excellent work! As promised, I will tell you the fear that has developed within me...' 
      },
    ]},
    27: { name: 'Grove Incarnate', title: 'The Living', speechBubbles: [
      { 
        placement: 'I wonder... during this next onslaught of fire, will you allow me to more deeply observe what is going on below the surface?', 
        complete: 'I have discovered that the King of Flame is NOT invincible, nor is he unstoppable...' 
      },
      { 
        placement: '...He is NOT impervious to any device, natural or magical. But there seems to be a catch...', 
        complete: 'Continue fighting, dear friend. I need time to ponder these new discoveries...' 
      },
      { 
        placement: '...The King of Flame seems to be inextricably connected to the core of Hexalon itself.', 
        complete: 'It appears that there is a way to destroy him once and for all, but I do not wish to dwell on that just yet...' 
      },
      { 
        placement: '...after this battle, we continue with the tale of Hexalon\'s first age.', 
        complete: 'After Rendwhisp\'s discovery, we held a council of the strongest and bravest among us at Stonekeep...' 
      },
      { 
        placement: '...Alas I would continue the story, but your sixth encounter has come. Do not give up, we\'re so close to the end!', 
        complete: 'We last left off at the Council of Stonekeep. in attendance was Sir Wickworthy, Gaelwynn, Dornthyr, and Lord Finstable, among others.' 
      },
    ]},
    28: { name: 'Grove Incarnate', title: 'The Living', speechBubbles: [
      { 
        placement: 'This newly assmebled council was called to discuss the future of Hexalon. It was called the War Council. You\'ve met many of its members.', 
        complete: 'The council made a proclamation...' 
      },
      { 
        placement: '...It was determined that we would concentrate our efforts on protecting the Ancient Grove in each realm at all costs.', 
        complete: 'We were winning the fight for many centuries, but soon it became apparent that the corrupted firelords were not going away...' 
      },
      { 
        placement: '...They were growing stronger, and we were growing weaker. Something had to be done.', 
        complete: 'A last ditch effort was made to destroy the firelords once and for all, let by Queen Ardent and her mount Mareveth...' 
      },
      { 
        placement: '...We thought we were victorious. We were not. The firelords continued to grow stronger with every passing day.', 
        complete: 'We are nearing the end of the story, but before we arrive there...' 
      },
      { 
        placement: '...A seventh battle against the King of Flame and his summoned firelords must be fought. Take heart, we will do what we can to hold him off!', 
        complete: 'A masterful showing. Now we come to the present, and we return to my great fear...' 
      },
    ]},
    29: { name: 'Grove Incarnate', title: 'The Living', speechBubbles: [
      { 
        placement: '...The fate of Hexalon is at stake, and I do not see a future in which it continues to exist.', 
        complete: 'Have you guessed what my fear is yet?' 
      },
      { 
        placement: '...I dare not speak it aloud...', 
        complete: 'I fear that if I\'m right, it means the end of not only you and me, but our entire world...' 
      },
      { 
        placement: '...My fear is this: the only way to destroy the King of Flame... is to destroy <span class="text-fire text-glow text-uppercase">Hexalon</span> itself!', 
        complete: 'Because the King of Flame derives his power directly from Hexalon\'s core, we must destroy Hexalon to stop him...' 
      },
      { 
        placement: '...Though it pains me to say it, I would not risk this evil spreading to other worlds.', 
        complete: 'I know that is a heavy burden to bear, but I believe it is our only hope.' 
      },
      { 
        placement: 'This is it, the eighth and final battle against the King of Flame. Should you succeed, this world will be no more. At least, it will not be recognizable as such. But we have to do this for the sake of the cosmos.', 
        complete: 'Aaaahhhhhh.... somehow I\'m... relieved... even though Hexalon has been forever changed. The King of Flame has perished once and for all!! You have done it. Though all is lost, you have done it.' 
      },
    ]},
    30: { name: 'Grove Incarnate', title: 'The Living', speechBubbles: [
      { 
        placement: 'Look! Only pieces and fragments of Hexalon remain. They will eventually be completely swallowed by the Blackfyre, and all the firelords will be swallowed up with it, like a snake eating its tail. Come, we die together in a blaze of glory. I will see you in the next life, dear cherished friend and savior of Hexalon!!'
      },
    ]},
  };

for (const key of Object.keys(HERO_PATTERNS)) {
  const pattern = HERO_PATTERNS[key];
  const groupNum = Number(key);
  const isGroveAncientBlessingGroup = groupNum >= 22 && groupNum <= 29;
  if (!pattern.powers) {
    pattern.powers = isGroveAncientBlessingGroup
      ? [{ ...GROVE_INCARNATE_ANCIENT_BLESSING_POWER }]
      : [{ ...DEFAULT_HERO_POWER }];
  }
  if (!pattern.bossWaveSpeech) {
    pattern.bossWaveSpeech = isGroveAncientBlessingGroup
      ? GROVE_INCARNATE_ANCIENT_BLESSING_SPEECH
      : DEFAULT_HERO_BOSS_WAVE_SPEECH;
  }
}

/** Short victory-line placeholders (tone matches each hero’s in-game voice). */
export const VICTORY_SPEECH_PLACEHOLDERS = {
  1: 'Splendid work, champion! The Ancient Grove sings of your valor!',
  2: 'You did it you did it!! Thank you thank you!',
  3: 'Impressive. Methodical. I might write a book about you.',
  4: 'A triumph worthy of verse! The chorus practically writes itself!',
  5: 'The seeds of hope take root. The Silver City may yet bloom again.',
  6: 'A dance of victory! The dunes themselves whirl in celebration!',
  7: 'Cloudband stands taller yet today.',
  8: 'Gaelwynn and I can live out our days in peace.',
  9: '*strums* A ballad for the ages! Encore, encore!!',
  10: 'Today, science has taken a great leap forward!',
  11: 'Order is restored, and I can walk these corridors without fear.',
  12: 'I can finally take to the skies with Rendwhisp again!',
  13: 'Perhaps the War Council will no longer be necessary...',
  14: 'Come, Sprigget, let us honor our hero together!',
  15: 'My sister and I are grateful! I sing and she dances in honor of you!',
  16: 'Sprigget only needs hiding spots for fun now! Not danger!',
  17: 'The water beings can thrive again, thanks to you.',
  18: 'I have always known there was a light inside you.',
  19: 'Highborn or low, today we bow to you. The realm remembers its champion.',
  20: 'The great demon will trouble us no more!',
  21: 'Not many alive today can boast of the dragons\'s favor. You are one of the few.',
  22: 'You did what no one else could. Hexalon lives!',
};

/**
 * Wave group 30 death, after the campaign victory screen has already been seen.
 * Same voices as {@link VICTORY_SPEECH_PLACEHOLDERS}, but Hexalon is gone.
 */
export const FINAL_STAND_SPEECH = {
  1: 'Your bravery, water wielder, will be remembered...',
  2: 'At least Faelith can no longer bother me!',
  3: 'I will tell your story in my next book.',
  4: 'Take heart! Heroes are forever remembered in song!',
  5: 'No more Silver City... My father and I must find a new home.',
  6: 'I will dance in honor of Hexalon... what\'s left of it.',
  7: 'Cloudband is no more. Where can I fly?',
  8: 'Hexalon may not be eternal, but my love for Gaelwynn is.',
  9: 'Do not worry, young one. The Bard\'s Guild will encourage those who have lost their homes.',
  10: 'One thing lasts beyond this physical world: knowledge. And we have it now.',
  11: 'I never thought I\'d live to see the day when my home was destroyed...',
  12: 'I will fly with Rendwhisp until we find a new home. Goodbye!',
  13: 'The elfkind thank you. We do not blame you for the evil deeds of the firelords.',
  14: 'Those demons have destroyed my home! All is lost.',
  15: 'Wherever you go next, take me with you, water wielder!',
  16: 'Sprigget has no place to hide now! Sprigget must run far away!',
  17: 'Somehow I knew the water beings would need to leave Hexalon eventually.',
  18: 'Do no trouble yourself, we know you did all you could. Thank you.',
  19: 'My brilliance will dazzle even without a planet to gallop across!',
  20: 'The demons have caused all of us great trouble. Take your rest, hero.',
  21: 'The only respite I have is knowing Deathwing has also lost his home.',
  22: 'I was the first to awaken on Hexalon, and now I will be the last.',
};
