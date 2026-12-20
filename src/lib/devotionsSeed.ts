import { DevotionType } from '../types/aposa';

export interface DevotionSeedItem {
  id: string;
  title: string;
  type: DevotionType;
  scripture?: string;
  scriptureQuote?: string;
  content: string;
  prayerPoint?: string;
  author: string;
}

export const STARTER_DEVOTIONS: DevotionSeedItem[] = [
  {
    id: 'seed_devotion_01',
    title: 'Anchored Before Lectures Begin',
    type: 'devotion',
    scripture: 'Psalm 5:3 (KJV)',
    scriptureQuote:
      'My voice shalt thou hear in the morning, O LORD; in the morning will I direct my prayer unto thee, and will look up.',
    content:
      'Campus schedules pull at your attention from the moment your alarm rings. Offering the first quiet minutes of the morning to God aligns your thoughts before deadlines, group projects, and hall noise compete for your peace. When you begin in fellowship with Him, clarity replaces frantic rushing.',
    prayerPoint: 'Lord, establish my thoughts this morning and order my steps across every lecture and duty today.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_02',
    title: 'Trusting God Beyond Exam Uncertainty',
    type: 'devotion',
    scripture: 'Proverbs 3:5-6 (KJV)',
    scriptureQuote:
      'Trust in the LORD with all thine heart; and lean not unto thine own understanding. In all thy ways acknowledge him, and he shall direct thy paths.',
    content:
      'Diligent study honors God, yet human confidence alone bends under pressure. Leaning on the Lord does not excuse preparation; it frees your mind from paralyzing fear while you prepare. Bring your syllabus and your anxieties before Him, trusting His wisdom to sharpen your understanding.',
    prayerPoint: 'Father, grant me focused retention as I study and quiet assurance that my future rests in You.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_03',
    title: 'Stewardship of Every Opportunity',
    type: 'devotion',
    scripture: 'Colossians 3:23-24 (KJV)',
    scriptureQuote:
      'And whatsoever ye do, do it heartily, as to the Lord, and not unto men; Knowing that of the Lord ye shall receive the reward of the inheritance: for ye serve the Lord Christ.',
    content:
      'Your degree work, laboratory hours, and fellowship responsibilities are not divided into secular and spiritual boxes. Whatever assignment sits in front of you today can become worship when done with integrity, thoroughness, and gratitude unto the Lord.',
    prayerPoint: 'Jesus, help me handle today’s coursework and service with wholehearted excellence as unto You.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_04',
    title: 'Light Inside Your Residence Hall',
    type: 'devotion',
    scripture: 'Matthew 5:14-16 (KJV)',
    scriptureQuote:
      'Ye are the light of the world. A city that is set on an hill cannot be hid. Neither do men light a candle, and put it under a bushel, but on a candlestick; and it giveth light unto all that are in the house. Let your light so shine before men, that they may see your good works, and glorify your Father which is in heaven.',
    content:
      'God strategically placed you on your corridor among roommates and classmates who observe how you react to stress, conflict, and disappointment. Kindness after a tough quiz, honesty in small things, and calm warmth turn an ordinary hall room into a witness of Christ.',
    prayerPoint: 'Lord, let my speech and attitude in my hall today quietly point others toward Your grace.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_05',
    title: 'Strength Renewed for Weary Weeks',
    type: 'devotion',
    scripture: 'Isaiah 40:29-31 (KJV)',
    scriptureQuote:
      'He giveth power to the faint; and to them that have no might he increaseth strength. Even the youths shall faint and be weary, and the young men shall utterly fall: But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint.',
    content:
      'Mid-semester fatigue often arrives quietly through late nights and packed weekends. God never asks you to sustain spiritual and academic life strictly on adrenaline. Pause to wait on Him in prayer and Scripture; His strength meets students right at the point of exhaustion.',
    prayerPoint: 'Heavenly Father, refresh my spirit, restore my stamina, and lift heavy weariness from my shoulders.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_06',
    title: 'Courage to Stand Apart in Integrity',
    type: 'devotion',
    scripture: 'Daniel 1:8 (KJV)',
    scriptureQuote:
      "But Daniel purposed in his heart that he would not defile himself with the portion of the king's meat, nor with the wine which he drank: therefore he requested of the prince of the eunuchs that he might not defile himself.",
    content:
      'Shortcuts in attendance, citations, or examinations can seem harmless when everyone treats them as routine. Yet quiet compromise erodes inner conviction. Resolve beforehand, like Daniel in Babylon, to walk in truth even when honesty costs comfort.',
    prayerPoint: 'Lord, anchor my convictions in truth so I never trade lasting character for temporary convenience.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_07',
    title: 'Guarding Peace in Season of Overload',
    type: 'devotion',
    scripture: 'Philippians 4:6-7 (KJV)',
    scriptureQuote:
      'Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God. And the peace of God, which passeth all understanding, shall keep your hearts and minds through Christ Jesus.',
    content:
      'Worry replays worst-case outcomes until peace drains away. Prayer turns those racing scenarios into honest petitions wrapped in thanksgiving. Notice how Scripture promises God’s peace as a sentinel standing guard over both heart and mind.',
    prayerPoint: 'Prince of Peace, replace anxious overthinking with steady confidence in Your faithfulness.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_08',
    title: 'Iron Sharpening Iron in Fellowship',
    type: 'devotion',
    scripture: 'Hebrews 10:24-25 (KJV)',
    scriptureQuote:
      'And let us consider one another to provoke unto love and to good works: Not forsaking the assembling of ourselves together, as the manner of some is; but exhorting one another: and so much the more, as ye see the day approaching.',
    content:
      'Isolated faith struggles to endure the pressures of university life. Showing up for prayer meetings, Bible studies, and hall fellowships is not just checking a box—it is how believers encourage weary friends, carry one another’s burdens, and stay rooted together.',
    prayerPoint: 'Father, knit our campus fellowship together in genuine love and mutual encouragement.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_09',
    title: 'Wisdom Free for the Asking',
    type: 'devotion',
    scripture: 'James 1:5 (KJV)',
    scriptureQuote:
      'If any of you lack wisdom, let him ask of God, that giveth to all men liberally, and upbraideth not; and it shall be given him.',
    content:
      'University presents decisions you have never faced before—from selecting electives and friends to managing finances and leadership commitments. God delights in giving practical, steady wisdom without scolding those who sincerely ask Him.',
    prayerPoint: 'Lord, pour out discernment for the choices, conversations, and research challenges ahead of me.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_10',
    title: 'Leading Through Humble Service',
    type: 'devotion',
    scripture: 'Mark 10:43-45 (KJV)',
    scriptureQuote:
      'But so shall it not be among you: but whosoever will be great among you, shall be your minister: And whosoever of you will be the chiefest, shall be servant of all. For even the Son of man came not to be ministered unto, but to minister, and to give his life a ransom for many.',
    content:
      'Campus titles can tempt us to measure significance by status or visibility. Jesus turned leadership upside down by taking up a towel and washing dusty feet. True influence in APOCASA grows from noticing overlooked people and serving gladly without applause.',
    prayerPoint: 'Jesus, cleanse my motives and teach me to serve my hall and fellowship with humility.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_11',
    title: 'Guided One Step at a Time',
    type: 'devotion',
    scripture: 'Psalm 119:105 (KJV)',
    scriptureQuote:
      'Thy word is a lamp unto my feet, and a light unto my path.',
    content:
      'God’s Word acts more like a handheld lantern than a stadium floodlight. You may not see every career detail five years ahead, yet Scripture clearly illuminates the next faithful step right in front of your feet today.',
    prayerPoint: 'Lord, thank You for lighting today’s path through Your Word; give me obedience for the step before me.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_12',
    title: 'Grace When You Fall Short',
    type: 'devotion',
    scripture: 'Lamentations 3:22-23 (KJV)',
    scriptureQuote:
      "It is of the LORD's mercies that we are not consumed, because his compassions fail not. They are new every morning: great is thy faithfulness.",
    content:
      'Whether you stumbled in consistency, spoke harshly in a stressful moment, or missed personal targets yesterday, condemnation wants to keep you distant from God. His mercies wake up fresh every single morning—return to Him immediately and begin again.',
    prayerPoint: 'Merciful God, I receive Your cleansing grace today; renew a steady, joyful spirit within me.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_13',
    title: 'Example of Faith in Your Youth',
    type: 'devotion',
    scripture: '1 Timothy 4:12 (KJV)',
    scriptureQuote:
      'Let no man despise thy youth; but be thou an example of the believers, in word, in conversation, in charity, in spirit, in faith, in purity.',
    content:
      'Spiritual maturity is not postponed until graduation. Right now in Level 100 through 400, your speech, purity, devotion, and compassion model what life under Christ looks like to an entire generation on campus.',
    prayerPoint: 'Father, empower me to set a consistent, winsome example in speech, conduct, love, and purity.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_14',
    title: 'Rooted Deeply Like a Living Tree',
    type: 'devotion',
    scripture: 'Psalm 1:1-3 (KJV)',
    scriptureQuote:
      'Blessed is the man that walketh not in the counsel of the ungodly, nor standeth in the way of sinners, nor sitteth in the seat of the scornful. But his delight is in the law of the LORD; and in his law doth he meditate day and night. And he shall be like a tree planted by the rivers of water, that bringeth forth his fruit in his season; his leaf also shall not wither; and whatsoever he doeth shall prosper.',
    content:
      'Streamside trees stay green even during dry semesters because their roots drink from hidden water sources daily. Meditating consistently on Scripture feeds inner stability so seasonal academic storms never uproot your joy.',
    prayerPoint: 'Lord, draw my heart away from empty distractions and root me deeply in Your truth.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_15',
    title: 'Seeking the Kingdom First',
    type: 'devotion',
    scripture: 'Matthew 6:33 (KJV)',
    scriptureQuote:
      'But seek ye first the kingdom of God, and his righteousness; and all these things shall be added unto you.',
    content:
      'Concerns about grades, housing, provisions, and post-campus plans easily dominate every waking thought. Putting God’s kingdom and righteousness in the driver’s seat places all other legitimate needs under His faithful care.',
    prayerPoint: 'King of kings, help me prioritize Your kingdom values over worry about tomorrow’s provisions.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_16',
    title: 'Words That Heal and Build Up',
    type: 'devotion',
    scripture: 'Ephesians 4:29 (KJV)',
    scriptureQuote:
      'Let no corrupt communication proceed out of your mouth, but that which is good to the use of edifying, that it may minister grace unto the hearers.',
    content:
      'Campus conversations, group chats, and hall banter move fast, making sarcasm or gossip easy habits. Let your words today carry grace that strengthens discouraged coursemates rather than tearing anyone down.',
    prayerPoint: 'Holy Spirit, set a watch over my tongue and digital messages so my words impart grace.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_17',
    title: 'Courage Over Competing Comparisons',
    type: 'devotion',
    scripture: 'Galatians 6:4-5 (KJV)',
    scriptureQuote:
      'But let every man prove his own work, and then shall he have rejoicing in himself alone, and not in another. For every man shall bear his own burden.',
    content:
      'Academic environments constantly tempt students to measure worth by comparing grades, skills, or backgrounds with peers. God evaluates faithfulness to the specific calling and gifts He entrusted to you, not someone else’s lane.',
    prayerPoint: 'Father, free me from envy and comparison, and keep me faithful in my own assignment.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_18',
    title: 'Praying Without Losing Heart',
    type: 'devotion',
    scripture: '1 Thessalonians 5:16-18 (KJV)',
    scriptureQuote:
      'Rejoice evermore. Pray without ceasing. In every thing give thanks: for this is the will of God in Christ Jesus concerning you.',
    content:
      'Prayer is not restricted to formal evening meetings or quiet rooms; it is an ongoing conversation woven through walks across campus, meals with friends, and study breaks. Gratitude transforms ordinary campus hours into altars of praise.',
    prayerPoint: 'Lord, cultivate a thankful, prayerful awareness of Your nearness throughout my entire day.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_19',
    title: 'Welcoming the Stranger and First-Timer',
    type: 'devotion',
    scripture: 'Romans 15:7 (KJV)',
    scriptureQuote:
      'Wherefore receive ye one another, as Christ also received us to the glory of God.',
    content:
      'Walking into a large lecture hall or a fellowship service for the first time can feel intimidating. Extending a sincere smile, saving a seat, or following up by phone reflects the welcoming heart of Christ toward us.',
    prayerPoint: 'Jesus, give me observant eyes to notice newcomers and welcome them warmly as You welcomed me.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_20',
    title: 'Contentment With Simple Provision',
    type: 'devotion',
    scripture: '1 Timothy 6:6-8 (KJV)',
    scriptureQuote:
      'But godliness with contentment is great gain. For we brought nothing into this world, and it is certain we can carry nothing out. And having food and raiment let us be therewith content.',
    content:
      'Student budgets can feel tight, especially toward the end of the semester. Godliness paired with contentment breaks the cycle of restless envy and frees you to be surprisingly generous even while trusting Him for daily needs.',
    prayerPoint: 'Provider God, thank You for every provision I already enjoy and teach me joyful contentment.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_21',
    title: 'Unshakeable Strength in Weakness',
    type: 'devotion',
    scripture: '2 Corinthians 12:9 (KJV)',
    scriptureQuote:
      'And he said unto me, My grace is sufficient for thee: for my strength is made perfect in weakness. Most gladly therefore will I rather glory in my infirmities, that the power of Christ may rest upon me.',
    content:
      'Realizing your limitations does not disqualify you from serving God effectively. In fact, honest humility opens room for Christ’s power to shine visibly through ordinary, imperfect students who rely completely on Him.',
    prayerPoint: 'Lord, let Your sufficient grace rest upon my limitations and work mightily through me today.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_22',
    title: 'Faithful in Small Beginnings',
    type: 'devotion',
    scripture: 'Luke 16:10 (KJV)',
    scriptureQuote:
      'He that is faithful in that which is least is faithful also in much: and he that is unjust in the least is unjust also in much.',
    content:
      'Before entrusting major influence, God observes how we steward minor details—showing up on time, tidying shared rooms, fulfilling a five-minute prayer duty, and finishing modest tasks cleanly.',
    prayerPoint: 'Father, train my heart to be deeply trustworthy in the small, quiet duties of today.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_23',
    title: 'Guardrails for a Pure Heart',
    type: 'devotion',
    scripture: 'Psalm 119:9-11 (KJV)',
    scriptureQuote:
      'Wherewithal shall a young man cleanse his way? by taking heed thereto according to thy word. With my whole heart have I sought thee: O let me not wander from thy commandments. Thy word have I hid in mine heart, that I might not sin against thee.',
    content:
      'Late-night scrolling and unguarded entertainment quietly dull spiritual hunger. Hiding Scripture in your memory equips your heart to recognize temptation early and choose holiness with clarity and joy.',
    prayerPoint: 'Lord, renew my mind through Your Word and protect my eyes, thoughts, and habits today.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_24',
    title: 'Bearing One Another’s Burdens',
    type: 'devotion',
    scripture: 'Galatians 6:2 (KJV)',
    scriptureQuote:
      "Bear ye one another's burdens, and so fulfil the law of Christ.",
    content:
      'Behind cheerful greetings on campus, friends may carry family strain, grief, or quiet academic anxiety. Taking time to listen patiently and pray together right there in the hallway brings Christ’s tangible comfort.',
    prayerPoint: 'Compassion of Christ, make me sensitive to friends who are silently hurting today.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_25',
    title: 'Do Not Grow Weary in Doing Good',
    type: 'devotion',
    scripture: 'Galatians 6:9 (KJV)',
    scriptureQuote:
      'And let us not be weary in well doing: for in due season we shall reap, if we faint not.',
    content:
      'Consistency in ministry, hall outreach, and academics rarely delivers instant applause. Keep sowing seeds of prayer, study, and kindness; in God’s appointed time, faithful sowing always produces an enduring harvest.',
    prayerPoint: 'Lord, keep my hands steady so I never quit doing good even when fruit seems slow.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_26',
    title: 'A Quiet Spirit Under Pressure',
    type: 'devotion',
    scripture: 'Psalm 46:10 (KJV)',
    scriptureQuote:
      'Be still, and know that I am God: I will be exalted among the heathen, I will be exalted in the earth.',
    content:
      'When deadlines collide and group projects feel chaotic, stillness before God reminds your soul who governs history. Stepping back for five quiet minutes of surrender restores perspective far faster than panic.',
    prayerPoint: 'Almighty God, quiet the noise inside my soul so I remember You are sovereign over all.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_27',
    title: 'Forgiveness That Frees the Heart',
    type: 'devotion',
    scripture: 'Colossians 3:13 (KJV)',
    scriptureQuote:
      'Forbearing one another, and forgiving one another, if any man have a quarrel against any: even as Christ forgave you, so also do ye.',
    content:
      'Shared living spaces and team ministry inevitably produce misunderstandings. Holding grudges poisons community life and hinders prayer. Choosing to forgive quickly—remembering how generously Christ forgave us—keeps fellowship healthy.',
    prayerPoint: 'Lord, give me humility and grace to release any offense and pursue peace quickly.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_28',
    title: 'Purpose Woven Into Every Major',
    type: 'devotion',
    scripture: 'Jeremiah 29:11 (KJV)',
    scriptureQuote:
      'For I know the thoughts that I think toward you, saith the LORD, thoughts of peace, and not of evil, to give you an expected end.',
    content:
      'Whether your timetable is filled with coding, nursing, education, business, or engineering, God holds purposeful plans for your training. Learn deeply today so you can serve communities wisely tomorrow.',
    prayerPoint: 'Lord, connect what I learn in the classroom with Your larger redemptive purpose for my life.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_29',
    title: 'Boldness Born of God’s Presence',
    type: 'devotion',
    scripture: 'Joshua 1:9 (KJV)',
    scriptureQuote:
      'Have not I commanded thee? Be strong and of a good courage; be not afraid, neither be thou dismayed: for the LORD thy God is with thee whithersoever thou goest.',
    content:
      'Courage is not the absence of nerves before presentations, tough conversations, or sharing your faith—it is obedience anchored in the certainty that the Lord walks beside you into every room.',
    prayerPoint: 'Lord, drive out timidity today and fill me with steady courage because You go with me.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_devotion_30',
    title: 'Finishing Well Together',
    type: 'devotion',
    scripture: 'Jude 1:24-25 (KJV)',
    scriptureQuote:
      'Now unto him that is able to keep you from falling, and to present you faultless before the presence of his glory with exceeding joy, To the only wise God our Saviour, be glory and majesty, dominion and power, both now and ever. Amen.',
    content:
      'Your spiritual walk across campus does not depend solely on willpower; God Himself actively keeps His children from stumbling and sustains them to the end. Walk forward today resting in His faithful keeping power.',
    prayerPoint: 'To You alone be glory, Lord—keep my steps firm in faith until the finish line.',
    author: 'APOCASA Editorial Team',
  },
];

export const STARTER_MOTIVATIONS: DevotionSeedItem[] = [
  {
    id: 'seed_motivation_01',
    title: 'Start Small, Stay Consistent',
    type: 'motivation',
    scripture: 'Zechariah 4:10',
    content:
      'Big semester turnarounds rarely happen in one heroic all-nighter; they grow from thirty focused minutes every day. Pick one hard chapter, open it right now, and trust steady daily progress over last-minute panic.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_02',
    title: 'Discipline Protects Your Dreams',
    type: 'motivation',
    scripture: 'Proverbs 12:1',
    content:
      'Motivation fluctuates with sleep and mood, whereas healthy routines carry you across the semester smoothly. Set clear study blocks, silence non-urgent notifications, and respect your future self through today’s discipline.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_03',
    title: 'Turn Setbacks Into Stepping Stones',
    type: 'motivation',
    scripture: 'Proverbs 24:16',
    content:
      'One disappointing quiz or rejected internship application does not define your capability or your semester. Extract the lesson honestly, adjust your study strategy, ask questions early, and get back up stronger.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_04',
    title: 'Value Deep Focus Over Busyness',
    type: 'motivation',
    scripture: 'Ephesians 5:15-16',
    content:
      'Looking busy between meetings and endless chats is very different from deep, focused progress. Dedicate uninterrupted blocks where only one task matters—quality clarity beats scattered hours every single time.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_05',
    title: 'Rest Is Part of Excellence',
    type: 'motivation',
    scripture: 'Psalm 127:2',
    content:
      'Chronic exhaustion tricks students into thinking nonstop grinding equals productivity, yet tired minds retain half as much. Guard proper sleep and Sabbath rest—a rested brain solves hard problems twice as fast.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_06',
    title: 'Ask Questions Without Fear',
    type: 'motivation',
    scripture: 'Proverbs 18:15',
    content:
      'Curiosity separates confident learners from silent spectators. Never let embarrassment keep you confused during lectures or tutorials; speaking up clarifies the concept for half the room too.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_07',
    title: 'Keep Your Word on Group Projects',
    type: 'motivation',
    scripture: 'Proverbs 22:1',
    content:
      'Your reputation on campus is built long before job interviews—through whether your group mates can count on your slides arriving on time and well researched. Reliability makes you stand out effortlessly.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_08',
    title: 'Master Your Morning Hours',
    type: 'motivation',
    scripture: 'Proverbs 6:6-8',
    content:
      'The first hour after waking often determines the pace of your whole day. Before social feeds hijack your focus, review your top three priorities, pray briefly, and knock out one important task early.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_09',
    title: 'Walk With Purpose-Driven Peers',
    type: 'motivation',
    scripture: 'Proverbs 13:20',
    content:
      'The friends around your hall table quietly normalize your habits, ambitions, and integrity. Choose study partners and fellowship friends who stretch your mind and sharpen your character.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_10',
    title: 'Preparation Defeats Exam Anxiety',
    type: 'motivation',
    scripture: 'Proverbs 21:5',
    content:
      'Stress spikes when revision begins too late. Breaking coursework into weekly review summaries lets knowledge settle naturally so you enter the exam hall calm, sharp, and prepared.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_11',
    title: 'Guard Your Attention Wisely',
    type: 'motivation',
    scripture: 'Proverbs 4:25',
    content:
      'Your attention is your sharpest academic asset. Constant phone checks fracture deep thinking and stretch two-hour assignments into all-nighters. Keep your eyes straight ahead on the priority in front of you.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_12',
    title: 'Excellence Is Built in Private',
    type: 'motivation',
    scripture: 'Proverbs 22:29',
    content:
      'Public success is simply private preparation catching up to an opportunity. Keep honing your writing, technical skills, and speaking habits even when nobody is grading you yet.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_13',
    title: 'Track Your Finances Carefully',
    type: 'motivation',
    scripture: 'Luke 14:28',
    content:
      'Small impulse expenses quietly drain semester upkeep faster than major purchases. Write down a realistic weekly budget, save a modest cushion first, and live peaceably within your plan.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_14',
    title: 'Read Beyond the Minimum Syllabus',
    type: 'motivation',
    scripture: 'Proverbs 1:5',
    content:
      'Passing only requires memorizing lecture slides; mastering your field requires genuine curiosity beyond them. Read extra articles, explore practical tutorials, and ask how theory solves real problems in society.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_15',
    title: 'Beat Procrastination With Five Minutes',
    type: 'motivation',
    scripture: 'Ecclesiastes 11:4',
    content:
      'Waiting until conditions feel ideal keeps great papers unwritten. Commit to working on that difficult task for just five honest minutes—often momentum takes over once you cross the starting line.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_16',
    title: 'Serve While You Grow',
    type: 'motivation',
    scripture: 'Proverbs 11:25',
    content:
      'Teaching a struggling Level 100 student or helping organize a hall event does not steal your study time—it clarifies your thinking and reminds you why learning matters beyond personal grades.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_17',
    title: 'Honor Deadlines Ahead of Time',
    type: 'motivation',
    scripture: '1 Corinthians 14:40',
    content:
      'Aim to finish assignments twenty-four hours before portals lock. That small margin absorbs Wi-Fi outages, formatting surprises, and printer queues without stealing your peace.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_18',
    title: 'Stay Teachable Through Feedback',
    type: 'motivation',
    scripture: 'Proverbs 19:20',
    content:
      'Constructive corrections from lecturers and mentors can sting pride, yet ignoring feedback keeps weak areas unfixed. Listen thoughtfully, improve the draft, and thank people who push you higher.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_19',
    title: 'Protect Both Physical and Mental Health',
    type: 'motivation',
    scripture: '1 Corinthians 6:19-20',
    content:
      'Hydrate properly, eat real meals instead of skipping nutrition during busy weeks, take short walks across campus, and talk to trusted mentors when stress feels heavy. Stewardship includes caring for your body.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_20',
    title: 'Prepare Today for Tomorrow’s Doors',
    type: 'motivation',
    scripture: 'Proverbs 10:4',
    content:
      'Opportunities for scholarships, leadership, and meaningful work rarely pause for people to get ready afterward. Keep your CV current, build tangible portfolio work, and practice clear communication now.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_21',
    title: 'Think Long-Term Beyond Current Pressures',
    type: 'motivation',
    scripture: 'Hebrews 12:1-2',
    content:
      'Tough semesters pass, while the habits, friendships, and resilience built inside them stay with you for decades. Keep the finish line clearly in view when today’s assignments feel tedious.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_22',
    title: 'Clean Spaces Clear Minds',
    type: 'motivation',
    scripture: 'Proverbs 24:3-4',
    content:
      'Five minutes straightening your study desk, organizing digital folders, and planning tomorrow’s checklist clears visual clutter that quietly drains mental energy.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_23',
    title: 'Speak Clarity Over Impostor Doubt',
    type: 'motivation',
    scripture: '2 Timothy 1:7',
    content:
      'Every accomplished researcher or senior once felt overwhelmed in an introductory lecture hall. You belong in your program because you worked to get here—keep learning patiently one concept at a time.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_24',
    title: 'Balance Ambition With Joy',
    type: 'motivation',
    scripture: 'Ecclesiastes 9:10',
    content:
      'High standards never require joyless anxiety. Celebrate small milestones—finishing a tricky lab report, supporting a hall friend, or completing today’s reading—with genuine gratitude.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_25',
    title: 'Listen Twice Before Speaking Once',
    type: 'motivation',
    scripture: 'James 1:19',
    content:
      'In team discussions, executive meetings, and residence conflicts, thoughtful listening builds deeper trust than dominating the microphone. Understand first; speak concisely second.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_26',
    title: 'Be Punctual Everywhere You Go',
    type: 'motivation',
    scripture: 'Proverbs 27:1',
    content:
      'Arriving five minutes early to lectures, prayer meetings, and appointments communicates quiet respect for other people’s time and gives your heart space to settle.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_27',
    title: 'Write Ideas Down Immediately',
    type: 'motivation',
    scripture: 'Habakkuk 2:2',
    content:
      'Bright insights, project ideas, and study gaps vanish within minutes if left strictly in memory. Carry a small notebook or notes app and capture clarity as soon as it sparks.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_28',
    title: 'Stay Grateful Amid Busy Semesters',
    type: 'motivation',
    scripture: 'Psalm 103:2',
    content:
      'Higher education itself is an extraordinary privilege to sharpen your mind and impact communities. Let gratitude fuel fresh enthusiasm even for challenging courses.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_29',
    title: 'Finish Every Chapter Before Moving On',
    type: 'motivation',
    scripture: 'Ecclesiastes 7:8',
    content:
      'Campus life sparkles with half-started goals. Practice completing tasks cleanly from introduction to conclusion so follow-through becomes your signature habit.',
    author: 'APOCASA Editorial Team',
  },
  {
    id: 'seed_motivation_30',
    title: 'Step Into Today With Confidence',
    type: 'motivation',
    scripture: 'Deuteronomy 31:6',
    content:
      'You are equipped with sound thinking, supportive fellowship, and God’s faithful guidance. Lift your head, organize today’s priority, and move forward with calm determination.',
    author: 'APOCASA Editorial Team',
  },
];

export const ALL_STARTER_DEVOTIONS: DevotionSeedItem[] = [
  ...STARTER_DEVOTIONS,
  ...STARTER_MOTIVATIONS,
];

