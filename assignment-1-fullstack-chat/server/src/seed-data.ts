export interface SeedUser {
  name: string;
  username: string;
  title: string;
  avatarColor: string;
}

export interface SeedMessage {
  author: string;
  content: string;
  minutesAgo: number;
  quoteIndex?: number;
}

export interface SeedConversation {
  key: string;
  kind: 'channel' | 'dm';
  name: string;
  members: string[];
  messages: SeedMessage[];
  unreadForJenny: number;
}

export const seedUsers: SeedUser[] = [
  {
    name: 'Jenny White',
    username: 'jenny',
    title: 'Community Manager',
    avatarColor: '#F59E0B',
  },
  {
    name: 'Devon Lane',
    username: 'devon',
    title: 'Developer Advocate',
    avatarColor: '#60A5FA',
  },
  {
    name: 'Courtney Henry',
    username: 'courtney',
    title: 'Product Designer',
    avatarColor: '#F472B6',
  },
  {
    name: 'Albert Flores',
    username: 'albert',
    title: 'Product Manager',
    avatarColor: '#34D399',
  },
  {
    name: 'Darlene Robertson',
    username: 'darlene',
    title: 'Frontend Engineer',
    avatarColor: '#A78BFA',
  },
  {
    name: 'Eric Nguyen',
    username: 'eric',
    title: 'Design Lead',
    avatarColor: '#FBBF24',
  },
  {
    name: 'Grace Lin',
    username: 'grace',
    title: 'Developer Relations',
    avatarColor: '#22D3EE',
  },
  {
    name: 'Lynne Chen',
    username: 'lynne',
    title: 'Community Programs',
    avatarColor: '#FB7185',
  },
  {
    name: 'Dani Ortiz',
    username: 'dani',
    title: 'Support Engineer',
    avatarColor: '#4ADE80',
  },
  {
    name: 'Tim Brooks',
    username: 'tim',
    title: 'Platform Engineer',
    avatarColor: '#94A3B8',
  },
  {
    name: 'Jerry Cole',
    username: 'jerry',
    title: 'Brand Designer',
    avatarColor: '#F97316',
  },
  {
    name: 'Allen Wei',
    username: 'allen',
    title: 'Solutions Engineer',
    avatarColor: '#818CF8',
  },
];

const everyone = seedUsers.map((user) => user.username);

export const seedConversations: SeedConversation[] = [
  {
    key: 'announcements',
    kind: 'channel',
    name: 'Announcements',
    members: everyone,
    unreadForJenny: 3,
    messages: [
      {
        author: 'jerry',
        content: '[File] Design Guideline.pdf',
        minutesAgo: 180,
      },
      {
        author: 'jerry',
        content:
          'Design guidelines are ready for review — please take a look when you have a minute.',
        minutesAgo: 175,
      },
      { author: 'jenny', content: 'Thanks Jerry!', minutesAgo: 170 },
      {
        author: 'jerry',
        content: 'Please leave comments by Friday.',
        minutesAgo: 160,
      },
      { author: 'lynne', content: 'Will do.', minutesAgo: 150 },
      {
        author: 'jerry',
        content: 'Updated the accessibility section with the new contrast rules.',
        minutesAgo: 140,
      },
      { author: 'tim', content: 'Looks good to me.', minutesAgo: 130 },
    ],
  },
  {
    key: 'share-your-story',
    kind: 'channel',
    name: 'Share Your Story',
    members: ['jenny', 'devon', 'allen', 'grace'],
    unreadForJenny: 5,
    messages: [
      {
        author: 'jenny',
        content:
          'If you want to learn from community builders & spur ideas from how others run virtual events, check out Vanilla Forums (11/17 - 11/18/20) for free.',
        minutesAgo: 62,
      },
      {
        author: 'devon',
        content: 'Check out Vanilla Forums (11/17 - 11/18/20) for free.',
        minutesAgo: 58,
        quoteIndex: 0,
      },
      { author: 'jenny', content: 'Merry thanks!', minutesAgo: 54 },
      {
        author: 'devon',
        content: "I will take a look & see if it's useful for us.",
        minutesAgo: 50,
      },
      {
        author: 'jenny',
        content: 'Great — let me know what you think.',
        minutesAgo: 45,
      },
      {
        author: 'devon',
        content: 'Will do. Also, do you have the design guideline doc?',
        minutesAgo: 40,
      },
      {
        author: 'jenny',
        content: 'Yes, Jerry shared it in #announcements.',
        minutesAgo: 35,
      },
      { author: 'devon', content: 'Perfect, thanks!', minutesAgo: 30 },
      {
        author: 'allen',
        content: 'Just joined the community — excited to be here 👋',
        minutesAgo: 25,
      },
      {
        author: 'jenny',
        content: 'Welcome aboard, @allen!',
        minutesAgo: 20,
      },
      {
        author: 'devon',
        content: 'Hey @jenny could you add the event notes to the shared drive?',
        minutesAgo: 16,
      },
      { author: 'jenny', content: 'On it.', minutesAgo: 12 },
      { author: 'devon', content: 'Thanks!', minutesAgo: 9 },
    ],
  },
  {
    key: 'general',
    kind: 'channel',
    name: 'General',
    members: everyone,
    unreadForJenny: 4,
    messages: [
      {
        author: 'tim',
        content:
          'If you want to learn more about community building, check out the resources channel.',
        minutesAgo: 90,
      },
      { author: 'eric', content: 'Great session today!', minutesAgo: 85 },
      {
        author: 'grace',
        content: 'Thanks everyone for joining.',
        minutesAgo: 80,
      },
      {
        author: 'albert',
        content: 'Recording will be posted soon.',
        minutesAgo: 75,
      },
      { author: 'darlene', content: 'Awesome 🙂', minutesAgo: 70 },
    ],
  },
  {
    key: 'design-product',
    kind: 'channel',
    name: 'Design product',
    members: ['jenny', 'eric', 'darlene', 'albert'],
    unreadForJenny: 2,
    messages: [
      { author: 'eric', content: 'Yeah I know 🙂', minutesAgo: 120 },
      {
        author: 'darlene',
        content: "Let's review the new mockups before Thursday.",
        minutesAgo: 115,
      },
      {
        author: 'albert',
        content: "I'll add them to Figma this afternoon.",
        minutesAgo: 110,
      },
      { author: 'jenny', content: 'Nice work all.', minutesAgo: 100 },
    ],
  },
  {
    key: 'product-team',
    kind: 'channel',
    name: 'Product team',
    members: ['jenny', 'grace', 'lynne', 'tim'],
    unreadForJenny: 3,
    messages: [
      {
        author: 'grace',
        content: '@lynne have time to huddle?',
        minutesAgo: 60,
      },
      { author: 'lynne', content: 'Sure, in 10.', minutesAgo: 55 },
      { author: 'tim', content: "I'll join too.", minutesAgo: 50 },
      { author: 'grace', content: 'Great.', minutesAgo: 45 },
    ],
  },
  {
    key: 'dm-courtney',
    kind: 'dm',
    name: '',
    members: ['jenny', 'courtney'],
    unreadForJenny: 2,
    messages: [
      {
        author: 'courtney',
        content: "So, what's your plan this weekend?",
        minutesAgo: 48,
      },
      {
        author: 'jenny',
        content: 'Probably hiking — you?',
        minutesAgo: 40,
      },
      {
        author: 'courtney',
        content: 'Nice! Let me know if you want company.',
        minutesAgo: 35,
      },
    ],
  },
  {
    key: 'dm-albert',
    kind: 'dm',
    name: '',
    members: ['jenny', 'albert'],
    unreadForJenny: 3,
    messages: [
      {
        author: 'albert',
        content: 'Hey Jenny, quick question about the community metrics.',
        minutesAgo: 95,
      },
      {
        author: 'jenny',
        content: "Sure, what's up?",
        minutesAgo: 90,
      },
      {
        author: 'albert',
        content: "What's the progress on that task?",
        minutesAgo: 85,
      },
      {
        author: 'albert',
        content: 'Ping me when you have a minute.',
        minutesAgo: 80,
      },
    ],
  },
  {
    key: 'dm-darlene',
    kind: 'dm',
    name: '',
    members: ['jenny', 'darlene'],
    unreadForJenny: 3,
    messages: [
      { author: 'darlene', content: "Yeah! You're right.", minutesAgo: 66 },
      { author: 'jenny', content: 'Told you 😄', minutesAgo: 60 },
      { author: 'darlene', content: "Let's sync tomorrow.", minutesAgo: 55 },
      { author: 'darlene', content: 'Sounds good.', minutesAgo: 50 },
    ],
  },
];
