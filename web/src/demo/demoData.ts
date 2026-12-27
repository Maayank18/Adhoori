import type { ThreadReply } from '../components/cinema/VoiceThread'

export type DemoCircle = 'family' | 'friends' | 'others'

export type DemoMember = {
  id: string
  name: string
  relation: string
  language: string
  circle: DemoCircle
  avatar?: string
}

export type DemoMemoryTranslation = {
  language: string
  text: string
  audio_url: string
  peaks: number[]
  cloned: boolean
  note?: string
}

export type DemoMemory = {
  id: string
  author_id: string
  author_name: string
  title: string
  kind: 'open' | 'adhoori'
  status: 'READY' | 'ADHOORI' | 'COMPLETE'
  visibility: 'all' | 'circle'
  photo_url: string
  audio_url: string
  peaks: number[]
  duration_ms: number
  language: string
  transcript_original: string
  translations: DemoMemoryTranslation[]
  follow_up?: string
  unheard: boolean
  prism_tone: string
  cloned_preview: boolean
}

export type DemoHeirloom = {
  id: string
  title: string
  doc_kind: 'letter' | 'wedding_card' | 'album_page' | 'postcard'
  source_language: string
  year_label: string
  photo_url: string
  extracted_text: string
  translations: Record<string, string>
  audio_url: string
  audio_peaks: number[]
  prism: { doc_kind: string; tone: string; confidence: number; provider: string }
}

export const DEMO_FAMILY_NAME = 'Garg Parivaar (Demo)'

export const DEMO_ME: DemoMember = {
  id: 'demo-mayank',
  name: 'Mayank',
  relation: 'You · Host',
  language: 'hi-IN',
  circle: 'family',
  avatar: '/demo/snow-bike.jpg',
}

export const DEMO_MEMBERS: DemoMember[] = [
  { id: 'demo-kanchan', name: 'Kanchan', relation: 'Mother', language: 'hi-IN', circle: 'family', avatar: '/demo/kanchan-deepak.jpg' },
  { id: 'demo-deepak', name: 'Deepak', relation: 'Father', language: 'hi-IN', circle: 'family', avatar: '/demo/kanchan-deepak.jpg' },
  { id: 'demo-nani', name: 'Nani', relation: 'Grandmother', language: 'hi-IN', circle: 'family', avatar: '/sample-wedding.jpg' },
  { id: 'demo-emily', name: 'Emily', relation: 'Travel buddy', language: 'en-IN', circle: 'friends', avatar: '/demo/night-lights.png' },
  { id: 'demo-tom', name: 'Tom', relation: 'Mountain partner', language: 'en-IN', circle: 'friends', avatar: '/demo/valley-balcony.jpg' },
  { id: 'demo-steve', name: 'Steve', relation: 'Photographer', language: 'en-IN', circle: 'friends', avatar: '/demo/mountain-sunset.jpg' },
  { id: 'demo-priya', name: 'Priya', relation: 'Cousin', language: 'hi-IN', circle: 'others' },
  { id: 'demo-aarav', name: 'Aarav', relation: 'College friend', language: 'en-IN', circle: 'others' },
]

export const DEMO_MEMORIES: DemoMemory[] = [
  {
    id: 'demo-mem-nani',
    author_id: 'demo-nani',
    author_name: 'Nani',
    title: 'Nani ki shaadi',
    kind: 'adhoori',
    status: 'ADHOORI',
    visibility: 'all',
    photo_url: '/sample-wedding.jpg',
    audio_url: '/nani-demo.wav',
    duration_ms: 13280,
    peaks: [
      0.91, 0.35, 0.56, 0.96, 0.57, 0.73, 0.8, 0.88, 0.64, 0.53, 0.63, 0.12,
      0.81, 0.84, 0.65, 0.52, 0.69, 0.77, 0.68, 0.49, 0.5, 1.0, 0.8, 0.59,
      0.96, 0.55, 0.75, 0.68, 0.2, 0.93, 0.77, 0.72, 0.78, 0.98, 0.69, 0.42,
    ],
    language: 'hi-IN',
    transcript_original:
      'बेटा, इस तस्वीर में देख… ये तेरी माँ की शादी की शाम थी। घर भर में गेंदे के फूल और दीयों की रौशनी थी। मैं दरवाज़े पर खड़ी बारात का इंतज़ार कर रही थी… तभी अचानक पीछे से किसी ने मेरा नाम पुकारा।',
    translations: [
      {
        language: 'en-IN',
        text: 'Beta, look at this photo… it was your mother’s wedding evening. Marigolds and glowing lamps filled the whole house. I stood at the doorway waiting for the baraat… just then, someone behind me suddenly called my name.',
        audio_url: '/nani-demo.wav',
        peaks: [0.91, 0.35, 0.56, 0.96, 0.57, 0.73, 0.8, 0.88, 0.64, 0.53, 0.63, 0.12, 0.81, 0.84, 0.65, 0.52, 0.69, 0.77, 0.68, 0.49, 0.5, 1.0, 0.8, 0.59, 0.96, 0.55, 0.75, 0.68, 0.2, 0.93, 0.77, 0.72, 0.78, 0.98, 0.69, 0.42],
        cloned: false,
        note: 'Demo preview — in live mode, consented voice cloning speaks this in Nani’s own voice.',
      },
    ],
    follow_up: 'Ask Nani who called her name at the doorway!',
    unheard: true,
    prism_tone: 'nostalgic',
    cloned_preview: true,
  },
  {
    id: 'demo-mem-mayank',
    author_id: 'demo-mayank',
    author_name: 'Mayank',
    title: 'Above the snow line',
    kind: 'open',
    status: 'READY',
    visibility: 'all',
    photo_url: '/demo/snow-bike.jpg',
    audio_url: '/demo/audio/mayank-snow.wav',
    duration_ms: 8160,
    peaks: [0.9, 0.73, 0.7, 0.76, 0.81, 0.67, 0.76, 0.54, 0.66, 0.37, 0.27, 0.12, 1.0, 0.84, 0.46, 0.76, 0.69, 0.3, 0.1, 0.71, 0.84, 0.76, 0.65, 0.39, 0.49, 0.77, 0.68, 0.92, 0.38, 0.64, 0.49, 0.65, 0.75, 0.39, 0.33, 0.08],
    language: 'hi-IN',
    transcript_original:
      'मनाली के ऊपर बर्फ़ में बाइक रुक गई थी… चारों तरफ़ सन्नाटा था, तभी बादलों के पीछे से वो नज़ारा दिखा जो कभी नहीं भूलेगा।',
    translations: [
      {
        language: 'en-IN',
        text: 'Above Manali the bike stopped right in the snow… silence stretched everywhere, and then from behind the clouds appeared a view I will never forget.',
        audio_url: '/demo/audio/mayank-snow.wav',
        peaks: [0.9, 0.73, 0.7, 0.76, 0.81, 0.67, 0.76, 0.54, 0.66, 0.37, 0.27, 0.12, 1.0, 0.84, 0.46, 0.76, 0.69, 0.3, 0.1, 0.71, 0.84, 0.76, 0.65, 0.39, 0.49, 0.77, 0.68, 0.92, 0.38, 0.64, 0.49, 0.65, 0.75, 0.39, 0.33, 0.08],
        cloned: false,
        note: 'Demo preview — live mode translates and clones in the speaker’s consented voice.',
      },
    ],
    unheard: false,
    prism_tone: 'lighthearted',
    cloned_preview: true,
  },
  {
    id: 'demo-mem-kanchan',
    author_id: 'demo-kanchan',
    author_name: 'Kanchan',
    title: 'Our favourite evening together',
    kind: 'open',
    status: 'READY',
    visibility: 'all',
    photo_url: '/demo/kanchan-deepak.jpg',
    audio_url: '/demo/audio/kanchan-home.wav',
    duration_ms: 7840,
    peaks: [0.81, 0.81, 0.66, 0.78, 0.57, 0.65, 0.65, 0.43, 0.55, 0.43, 0.88, 0.44, 0.76, 0.41, 0.27, 0.37, 0.82, 0.68, 0.51, 0.59, 0.86, 0.49, 0.41, 0.08, 0.82, 0.82, 0.61, 0.47, 0.42, 1.0, 0.75, 0.91, 0.54, 0.84, 0.3, 0.08],
    language: 'hi-IN',
    transcript_original:
      'हम दोनों की ये तस्वीर घर की सबसे प्यारी शाम की है। दीपक बस मुस्कुरा रहे थे, और उस दिन एक पुराना वादा पूरा हुआ।',
    translations: [
      {
        language: 'en-IN',
        text: 'This portrait of us is from our warmest evening at home. Deepak just kept smiling, and that day an old promise finally came true.',
        audio_url: '/demo/audio/kanchan-home.wav',
        peaks: [0.81, 0.81, 0.66, 0.78, 0.57, 0.65, 0.65, 0.43, 0.55, 0.43, 0.88, 0.44, 0.76, 0.41, 0.27, 0.37, 0.82, 0.68, 0.51, 0.59, 0.86, 0.49, 0.41, 0.08, 0.82, 0.82, 0.61, 0.47, 0.42, 1.0, 0.75, 0.91, 0.54, 0.84, 0.3, 0.08],
        cloned: false,
        note: 'Demo preview — live mode translates and clones in Kanchan’s consented voice.',
      },
    ],
    unheard: true,
    prism_tone: 'emotional',
    cloned_preview: true,
  },
  {
    id: 'demo-mem-emily',
    author_id: 'demo-emily',
    author_name: 'Emily',
    title: 'Midnight valley lights',
    kind: 'open',
    status: 'READY',
    visibility: 'all',
    photo_url: '/demo/night-lights.png',
    audio_url: '/demo/audio/emily-night.wav',
    duration_ms: 9920,
    peaks: [0.61, 1.0, 0.8, 0.51, 0.97, 0.87, 0.86, 0.65, 0.34, 0.29, 0.48, 0.51, 0.79, 0.56, 0.08, 0.17, 0.71, 0.9, 0.69, 0.87, 0.67, 0.46, 0.22, 0.78, 0.96, 0.61, 0.46, 0.37, 0.78, 0.44, 0.86, 0.63, 0.87, 0.65, 0.39, 0.18],
    language: 'en-IN',
    transcript_original:
      'At midnight the whole valley went quiet, just pine trees and tiny golden lights below. I remember thinking I have to call everyone back home.',
    translations: [
      {
        language: 'hi-IN',
        text: 'आधी रात को पूरी घाटी शांत हो गई थी—बस चीड़ के पेड़ और नीचे जगमगाती सुनहरी रौशनियाँ। मैंने सोचा, घर पर सबको फ़ोन करना होगा।',
        audio_url: '/demo/audio/emily-night.wav',
        peaks: [0.61, 1.0, 0.8, 0.51, 0.97, 0.87, 0.86, 0.65, 0.34, 0.29, 0.48, 0.51, 0.79, 0.56, 0.08, 0.17, 0.71, 0.9, 0.69, 0.87, 0.67, 0.46, 0.22, 0.78, 0.96, 0.61, 0.46, 0.37, 0.78, 0.44, 0.86, 0.63, 0.87, 0.65, 0.39, 0.18],
        cloned: false,
        note: 'Demo preview — live mode translates and clones in Emily’s consented voice.',
      },
    ],
    unheard: true,
    prism_tone: 'nostalgic',
    cloned_preview: true,
  },
  {
    id: 'demo-mem-tom',
    author_id: 'demo-tom',
    author_name: 'Tom',
    title: 'Wrong trail, best view',
    kind: 'adhoori',
    status: 'ADHOORI',
    visibility: 'all',
    photo_url: '/demo/valley-balcony.jpg',
    audio_url: '/demo/audio/tom-valley.wav',
    duration_ms: 9040,
    peaks: [0.73, 0.9, 0.94, 0.76, 0.61, 0.52, 0.08, 0.77, 0.78, 0.73, 0.16, 0.87, 0.97, 1.0, 0.62, 0.71, 0.66, 0.49, 0.25, 0.08, 0.91, 0.53, 0.59, 0.64, 0.55, 0.42, 0.77, 0.92, 0.45, 0.11, 0.45, 0.31, 0.91, 0.7, 0.48, 0.08],
    language: 'en-IN',
    transcript_original:
      'First morning on the balcony, freezing air, river roaring underneath the bridge. Halfway through my coffee I realized we took the wrong trail.',
    translations: [
      {
        language: 'hi-IN',
        text: 'बालकनी पर पहली सुबह—ठंडी हवा और पुल के नीचे गरजती नदी। आधी कॉफ़ी पीते हुए एहसास हुआ कि हमने ग़लत रास्ता ले लिया था।',
        audio_url: '/demo/audio/tom-valley.wav',
        peaks: [0.73, 0.9, 0.94, 0.76, 0.61, 0.52, 0.08, 0.77, 0.78, 0.73, 0.16, 0.87, 0.97, 1.0, 0.62, 0.71, 0.66, 0.49, 0.25, 0.08, 0.91, 0.53, 0.59, 0.64, 0.55, 0.42, 0.77, 0.92, 0.45, 0.11, 0.45, 0.31, 0.91, 0.7, 0.48, 0.08],
        cloned: false,
        note: 'Demo preview — live mode translates and clones in Tom’s consented voice.',
      },
    ],
    follow_up: 'Ask Tom where that wrong trail actually led!',
    unheard: false,
    prism_tone: 'lighthearted',
    cloned_preview: true,
  },
  {
    id: 'demo-mem-steve',
    author_id: 'demo-steve',
    author_name: 'Steve',
    title: 'Last five minutes of gold',
    kind: 'open',
    status: 'READY',
    visibility: 'all',
    photo_url: '/demo/mountain-sunset.jpg',
    audio_url: '/demo/audio/steve-sunset.wav',
    duration_ms: 9040,
    peaks: [0.75, 0.94, 0.62, 1.0, 0.15, 0.79, 0.82, 0.45, 0.64, 0.76, 0.26, 0.73, 0.57, 0.52, 0.21, 0.08, 0.55, 0.73, 0.82, 0.47, 0.72, 0.76, 0.6, 0.61, 0.65, 0.67, 0.59, 0.73, 0.52, 0.56, 0.47, 0.65, 0.53, 0.44, 0.12, 0.08],
    language: 'en-IN',
    transcript_original:
      'We chased the last five minutes of sunlight across the ridge. The sky turned amber right before someone shouted from the tea stall behind us.',
    translations: [
      {
        language: 'hi-IN',
        text: 'हम पहाड़ी के पार सूरज की आख़िरी पाँच मिनट की धूप का पीछा कर रहे थे। आसमान सुनहरा हुआ ही था कि पीछे चाय की दुकान से किसी ने आवाज़ लगाई।',
        audio_url: '/demo/audio/steve-sunset.wav',
        peaks: [0.75, 0.94, 0.62, 1.0, 0.15, 0.79, 0.82, 0.45, 0.64, 0.76, 0.26, 0.73, 0.57, 0.52, 0.21, 0.08, 0.55, 0.73, 0.82, 0.47, 0.72, 0.76, 0.6, 0.61, 0.65, 0.67, 0.59, 0.73, 0.52, 0.56, 0.47, 0.65, 0.53, 0.44, 0.12, 0.08],
        cloned: false,
        note: 'Demo preview — live mode translates and clones in Steve’s consented voice.',
      },
    ],
    unheard: false,
    prism_tone: 'nostalgic',
    cloned_preview: true,
  },
]

export const DEMO_SEED_REPLIES: Record<string, ThreadReply[]> = {
  'demo-mem-kanchan': [
    {
      id: 'dr-1',
      kind: 'reaction',
      author_id: 'demo-deepak',
      author_name: 'Deepak',
      reaction: '♥',
      text_content: null,
      audio_url: null,
      created_at: '2026-12-26T18:10:00Z',
    },
    {
      id: 'dr-2',
      kind: 'text',
      author_id: 'demo-mayank',
      author_name: 'Mayank',
      reaction: null,
      text_content: 'Best picture of you two! Framing this for the living room.',
      audio_url: null,
      created_at: '2026-12-26T18:16:00Z',
    },
  ],
  'demo-mem-emily': [
    {
      id: 'dr-3',
      kind: 'voice',
      author_id: 'demo-steve',
      author_name: 'Steve',
      reaction: null,
      text_content: null,
      audio_url: '/demo/audio/steve-sunset.wav',
      duration_ms: 9040,
      peaks: [0.75, 0.94, 0.62, 1.0, 0.15, 0.79, 0.82, 0.45, 0.64, 0.76, 0.26, 0.73, 0.57, 0.52, 0.21, 0.08, 0.55, 0.73, 0.82, 0.47, 0.72, 0.76, 0.6, 0.61, 0.65, 0.67, 0.59, 0.73, 0.52, 0.56, 0.47, 0.65, 0.53, 0.44, 0.12, 0.08],
      language: 'en-IN',
      same_language: false,
      created_at: '2026-12-26T20:02:00Z',
    },
  ],
}

export const DEMO_HEIRLOOMS: DemoHeirloom[] = [
  {
    id: 'demo-hl-wedding',
    title: 'Garg Parivaar Wedding Card',
    doc_kind: 'wedding_card',
    source_language: 'hi-IN',
    year_label: '1978',
    photo_url: '/demo/wedding-card.jpg',
    extracted_text:
      '॥ श्री गणेशाय नमः ॥\nशुभ विवाह निमंत्रण\n\nप्रिय परिवारजन,\nआप सभी को बड़े हर्ष के साथ सूचित किया जाता है कि गर्ग परिवार के शुभ विवाह समारोह में आप सपरिवार पधारकर वर-वधू को आशीर्वाद प्रदान करें।\n\n— सस्नेह, गर्ग परिवार (1978)',
    translations: {
      'en-IN':
        '॥ Shri Ganeshaya Namah ॥\nWedding Invitation\n\nDear Family,\nWith immense joy we invite you and your family to grace the auspicious wedding ceremony of the Garg family and bless the bride and groom.\n\n— With warmth, Garg Parivaar (1978)',
    },
    audio_url: '/demo/audio/wedding-card.wav',
    audio_peaks: [0.55, 0.67, 0.61, 0.79, 0.62, 0.2, 0.65, 0.66, 0.7, 0.87, 0.4, 0.08, 1.0, 0.59, 0.45, 0.22, 0.52, 0.73, 0.74, 0.88, 0.44, 0.63, 0.45, 0.83, 0.71, 0.69, 0.61, 0.66, 0.14, 0.33, 0.63, 0.61, 0.38, 0.69, 0.65, 0.2],
    prism: { doc_kind: 'wedding_card', tone: 'celebratory', confidence: 0.94, provider: 'sarvam-prism' },
  },
  {
    id: 'demo-hl-chai',
    title: 'Terrace Evening Note',
    doc_kind: 'album_page',
    source_language: 'hi-IN',
    year_label: '2024',
    photo_url: '/demo/chai-terrace.jpg',
    extracted_text:
      'छत पर कुल्हड़ वाली चाय और पहाड़ों की ठंडी हवा। इस शाम हम सबने तय किया था कि हर महीने एक दिन फ़ोन रखकर सिर्फ़ पुरानी तस्वीरें देखेंगे।',
    translations: {
      'en-IN':
        'Clay-cup masala chai on the rooftop terrace and cool mountain air. That evening we promised to put our phones down once a month and look through old family photographs together.',
    },
    audio_url: '/demo/audio/kanchan-home.wav',
    audio_peaks: [0.81, 0.81, 0.66, 0.78, 0.57, 0.65, 0.65, 0.43, 0.55, 0.43, 0.88, 0.44, 0.76, 0.41, 0.27, 0.37, 0.82, 0.68, 0.51, 0.59, 0.86, 0.49, 0.41, 0.08, 0.82, 0.82, 0.61, 0.47, 0.42, 1.0, 0.75, 0.91, 0.54, 0.84, 0.3, 0.08],
    prism: { doc_kind: 'album_page', tone: 'nostalgic', confidence: 0.91, provider: 'sarvam-prism' },
  },
]
