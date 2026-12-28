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

// 15 portals around Mayank (16 total in Garg Parivaar) across 3 circles & 5 Indian languages!
export const DEMO_MEMBERS: DemoMember[] = [
  // Family ring (5 portals around You)
  { id: 'demo-kanchan', name: 'Kanchan', relation: 'Mother', language: 'hi-IN', circle: 'family', avatar: '/demo/kanchan-deepak.jpg' },
  { id: 'demo-deepak', name: 'Deepak', relation: 'Father', language: 'hi-IN', circle: 'family', avatar: '/demo/kanchan-deepak.jpg' },
  { id: 'demo-nani', name: 'Nani', relation: 'Grandmother', language: 'hi-IN', circle: 'family', avatar: '/sample-wedding.jpg' },
  { id: 'demo-dadu', name: 'Dadu', relation: 'Grandfather', language: 'hi-IN', circle: 'family', avatar: '/demo/dadu-radio.jpg' },
  { id: 'demo-bua', name: 'Meera Bua', relation: 'Aunt', language: 'hi-IN', circle: 'family', avatar: '/demo/grandma-kitchen.jpg' },

  // Friends ring (6 portals across English, Tamil & Telugu)
  { id: 'demo-emily', name: 'Emily', relation: 'Travel buddy', language: 'en-IN', circle: 'friends', avatar: '/demo/night-lights.png' },
  { id: 'demo-tom', name: 'Tom', relation: 'Mountain partner', language: 'en-IN', circle: 'friends', avatar: '/demo/valley-balcony.jpg' },
  { id: 'demo-steve', name: 'Steve', relation: 'Photographer', language: 'en-IN', circle: 'friends', avatar: '/demo/mountain-sunset.jpg' },
  { id: 'demo-kavya', name: 'Kavya', relation: 'Chennai friend', language: 'ta-IN', circle: 'friends', avatar: '/demo/chai-terrace.jpg' },
  { id: 'demo-rohan', name: 'Rohan', relation: 'Childhood friend', language: 'te-IN', circle: 'friends', avatar: '/demo/childhood-bicycle.jpg' },
  { id: 'demo-aarav', name: 'Aarav', relation: 'College friend', language: 'en-IN', circle: 'friends', avatar: '/demo/college-bus.jpg' },

  // Others ring (4 portals across Marathi, Hindi & English)
  { id: 'demo-priya', name: 'Priya', relation: 'Cousin', language: 'hi-IN', circle: 'others', avatar: '/demo/college-bus.jpg' },
  { id: 'demo-arjun', name: 'Arjun', relation: 'Pune cousin', language: 'mr-IN', circle: 'others', avatar: '/demo/diwali-courtyard.jpg' },
  { id: 'demo-ananya', name: 'Ananya', relation: 'Neighbour', language: 'hi-IN', circle: 'others', avatar: '/demo/diwali-courtyard.jpg' },
  { id: 'demo-vikram', name: 'Vikram Uncle', relation: 'Family elder', language: 'en-IN', circle: 'others', avatar: '/demo/dadu-radio.jpg' },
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
    id: 'demo-mem-dadu',
    author_id: 'demo-dadu',
    author_name: 'Dadu',
    title: '1983 Radio Final',
    kind: 'adhoori',
    status: 'ADHOORI',
    visibility: 'all',
    photo_url: '/demo/dadu-radio.jpg',
    audio_url: '/demo/audio/dadu-radio.wav',
    duration_ms: 10480,
    peaks: [
      0.81, 0.73, 0.78, 0.79, 0.61, 0.32, 0.96, 0.68, 0.65, 0.85, 0.8, 0.79,
      0.68, 0.48, 0.71, 0.62, 0.74, 0.21, 0.08, 0.84, 1.0, 0.8, 0.44, 0.83,
      0.61, 0.73, 0.7, 0.14, 0.67, 0.9, 0.73, 0.78, 0.83, 0.89, 0.51, 0.16,
    ],
    language: 'hi-IN',
    transcript_original:
      '1983 की वो शाम… पूरा मोहल्ला इसी रेडियो के आगे बैठकर फ़ाइनल सुन रहा था। आख़िरी ओवर में अचानक बिजली चली गई… और तभी किसी ने बाहर से आवाज़ लगाई।',
    translations: [
      {
        language: 'en-IN',
        text: 'That evening in 1983… the whole neighbourhood sat huddled around this very radio listening to the final. In the last over, the power suddenly went out… and just then someone shouted from outside.',
        audio_url: '/demo/audio/dadu-radio.wav',
        peaks: [0.81, 0.73, 0.78, 0.79, 0.61, 0.32, 0.96, 0.68, 0.65, 0.85, 0.8, 0.79, 0.68, 0.48, 0.71, 0.62, 0.74, 0.21, 0.08, 0.84, 1.0, 0.8, 0.44, 0.83, 0.61, 0.73, 0.7, 0.14, 0.67, 0.9, 0.73, 0.78, 0.83, 0.89, 0.51, 0.16],
        cloned: false,
        note: 'Demo preview — live mode translates and clones in Dadu’s consented voice.',
      },
    ],
    follow_up: 'Ask Dadu how they heard the final ball after the power cut!',
    unheard: true,
    prism_tone: 'exciting',
    cloned_preview: true,
  },
  {
    id: 'demo-mem-bua',
    author_id: 'demo-bua',
    author_name: 'Meera Bua',
    title: 'Sunday mornings & brass chai',
    kind: 'open',
    status: 'READY',
    visibility: 'all',
    photo_url: '/demo/grandma-kitchen.jpg',
    audio_url: '/demo/audio/bua-kitchen.wav',
    duration_ms: 9120,
    peaks: [
      0.88, 0.83, 0.43, 0.65, 0.71, 0.51, 0.63, 0.32, 0.86, 0.57, 0.45, 0.59,
      0.52, 0.67, 0.29, 0.67, 0.73, 0.46, 0.61, 0.52, 0.34, 0.51, 1.0, 0.63,
      0.56, 0.73, 0.84, 0.54, 0.72, 0.47, 0.66, 0.33, 0.55, 0.52, 0.22, 0.08,
    ],
    language: 'hi-IN',
    transcript_original:
      'रविवार की सुबह दादी के हाथ के गरम पराठे और पीतल की केतली वाली अदरक चाय… पूरा घर एक ही मेज़ पर बैठकर बस हँसता रहता था।',
    translations: [
      {
        language: 'en-IN',
        text: 'Sunday mornings meant hot parathas made by Dadi and ginger chai from the brass kettle… the whole family sat around one table just laughing together.',
        audio_url: '/demo/audio/bua-kitchen.wav',
        peaks: [0.88, 0.83, 0.43, 0.65, 0.71, 0.51, 0.63, 0.32, 0.86, 0.57, 0.45, 0.59, 0.52, 0.67, 0.29, 0.67, 0.73, 0.46, 0.61, 0.52, 0.34, 0.51, 1.0, 0.63, 0.56, 0.73, 0.84, 0.54, 0.72, 0.47, 0.66, 0.33, 0.55, 0.52, 0.22, 0.08],
        cloned: false,
        note: 'Demo preview — live mode translates and clones in Meera Bua’s consented voice.',
      },
    ],
    unheard: true,
    prism_tone: 'heartwarming',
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
  {
    id: 'demo-mem-kavya',
    author_id: 'demo-kavya',
    author_name: 'Kavya',
    title: 'Temple bells & filter coffee',
    kind: 'open',
    status: 'READY',
    visibility: 'all',
    photo_url: '/demo/chai-terrace.jpg',
    audio_url: '/demo/audio/kavya-tamil.wav',
    duration_ms: 9280,
    peaks: [
      1.0, 0.81, 0.72, 0.81, 0.68, 0.68, 0.54, 0.72, 0.22, 0.78, 0.67, 0.55,
      0.38, 0.74, 0.69, 0.56, 0.69, 0.65, 0.73, 0.77, 0.72, 0.38, 0.08, 0.55,
      0.61, 0.82, 0.65, 0.54, 0.53, 0.75, 0.52, 0.44, 0.54, 0.85, 0.37, 0.08,
    ],
    language: 'ta-IN',
    transcript_original:
      'மாலையில் கோவில் மணி ஒலிக்கும்போது பாட்டியின் வீட்டு ஃபில்டர் காபி மணம் தெரு முழுவதும் பரவும். அந்தப் பழைய நாட்கள் இன்னும் மனசில் அப்படியே இருக்கு.',
    translations: [
      {
        language: 'en-IN',
        text: 'When the temple bells rang at dusk, the aroma of Paati’s filter coffee drifted across the entire street. Those old evenings still live vividly in my heart.',
        audio_url: '/demo/audio/kavya-tamil.wav',
        peaks: [1.0, 0.81, 0.72, 0.81, 0.68, 0.68, 0.54, 0.72, 0.22, 0.78, 0.67, 0.55, 0.38, 0.74, 0.69, 0.56, 0.69, 0.65, 0.73, 0.77, 0.72, 0.38, 0.08, 0.55, 0.61, 0.82, 0.65, 0.54, 0.53, 0.75, 0.52, 0.44, 0.54, 0.85, 0.37, 0.08],
        cloned: false,
        note: 'Real Tamil Sarvam Bulbul narration — live mode translates & clones into your language.',
      },
    ],
    unheard: true,
    prism_tone: 'nostalgic',
    cloned_preview: true,
  },
  {
    id: 'demo-mem-rohan',
    author_id: 'demo-rohan',
    author_name: 'Rohan',
    title: 'First ride down the yellow lane',
    kind: 'open',
    status: 'READY',
    visibility: 'all',
    photo_url: '/demo/childhood-bicycle.jpg',
    audio_url: '/demo/audio/rohan-bicycle.wav',
    duration_ms: 10080,
    peaks: [
      0.63, 0.91, 0.88, 0.54, 0.56, 0.42, 0.6, 0.62, 0.6, 0.49, 0.6, 0.68,
      1.0, 0.65, 0.72, 0.75, 0.41, 0.55, 0.42, 0.47, 0.75, 0.57, 0.78, 0.81,
      0.66, 0.62, 0.82, 0.58, 0.97, 0.7, 0.63, 0.7, 0.65, 0.5, 0.49, 0.37,
    ],
    language: 'te-IN',
    transcript_original:
      'పసుపు గోడ పక్కన ఆ పాత సైకిల్ చూస్తేనే చిన్ననాటి రోజులు గుర్తొస్తాయి. మొదటిసారి నేను ఎవరి సహాయం లేకుండా వీధి చివరి దాకా తొక్కాను.',
    translations: [
      {
        language: 'en-IN',
        text: 'Seeing that old bicycle against the yellow wall brings back childhood instantly. That was the very first time I pedalled all the way to the end of the lane without anyone holding on.',
        audio_url: '/demo/audio/rohan-bicycle.wav',
        peaks: [0.63, 0.91, 0.88, 0.54, 0.56, 0.42, 0.6, 0.62, 0.6, 0.49, 0.6, 0.68, 1.0, 0.65, 0.72, 0.75, 0.41, 0.55, 0.42, 0.47, 0.75, 0.57, 0.78, 0.81, 0.66, 0.62, 0.82, 0.58, 0.97, 0.7, 0.63, 0.7, 0.65, 0.5, 0.49, 0.37],
        cloned: false,
        note: 'Real Telugu Sarvam Bulbul narration — live mode translates & clones into your language.',
      },
    ],
    unheard: false,
    prism_tone: 'joyful',
    cloned_preview: true,
  },
  {
    id: 'demo-mem-priya',
    author_id: 'demo-priya',
    author_name: 'Priya',
    title: 'Last bus in the monsoon',
    kind: 'adhoori',
    status: 'ADHOORI',
    visibility: 'all',
    photo_url: '/demo/college-bus.jpg',
    audio_url: '/demo/audio/priya-bus.wav',
    duration_ms: 8160,
    peaks: [
      1.0, 0.58, 0.91, 0.88, 0.64, 0.72, 0.54, 0.63, 0.32, 0.18, 0.08, 0.54,
      0.46, 0.78, 0.76, 0.61, 0.66, 0.37, 0.11, 0.08, 0.99, 0.69, 0.7, 0.61,
      0.86, 0.6, 0.75, 0.6, 0.34, 0.08, 0.98, 0.59, 0.48, 0.61, 0.51, 0.15,
    ],
    language: 'hi-IN',
    transcript_original:
      'बारिश में हम बस स्टॉप पर भीग रहे थे, सबकी आख़िरी बस निकल गई थी। तभी चाय की दुकान वाले भैया ने एक पुरानी तस्वीर निकाली…',
    translations: [
      {
        language: 'en-IN',
        text: 'We stood soaked at the hill-station bus stop after the last bus had left. Just then, the tea-stall brother pulled out an old photograph from under the counter…',
        audio_url: '/demo/audio/priya-bus.wav',
        peaks: [1.0, 0.58, 0.91, 0.88, 0.64, 0.72, 0.54, 0.63, 0.32, 0.18, 0.08, 0.54, 0.46, 0.78, 0.76, 0.61, 0.66, 0.37, 0.11, 0.08, 0.99, 0.69, 0.7, 0.61, 0.86, 0.6, 0.75, 0.6, 0.34, 0.08, 0.98, 0.59, 0.48, 0.61, 0.51, 0.15],
        cloned: false,
        note: 'Demo preview — live mode translates and clones in Priya’s consented voice.',
      },
    ],
    follow_up: 'Ask Priya whose face was in that old tea-stall photograph!',
    unheard: true,
    prism_tone: 'mysterious',
    cloned_preview: true,
  },
  {
    id: 'demo-mem-arjun',
    author_id: 'demo-arjun',
    author_name: 'Arjun',
    title: 'Diwali diyas in the courtyard',
    kind: 'open',
    status: 'READY',
    visibility: 'all',
    photo_url: '/demo/diwali-courtyard.jpg',
    audio_url: '/demo/audio/arjun-diwali.wav',
    duration_ms: 8800,
    peaks: [
      0.99, 0.85, 0.77, 0.8, 0.81, 0.08, 0.62, 0.67, 0.89, 0.64, 0.88, 0.64,
      0.72, 0.85, 0.82, 0.81, 0.48, 0.16, 0.23, 0.69, 0.97, 0.68, 0.58, 0.59,
      0.53, 0.78, 0.57, 0.59, 1.0, 0.58, 0.86, 0.57, 0.63, 0.49, 0.37, 0.11,
    ],
    language: 'mr-IN',
    transcript_original:
      'दिवाळीच्या संध्याकाळी संपूर्ण अंगण पणत्यांनी उजळून निघायचं. आजीने त्या दिवशी गच्चीवर बसून आम्हाला एक जुनी गोष्ट सांगितली होती.',
    translations: [
      {
        language: 'en-IN',
        text: 'On Diwali evenings our entire courtyard would glow with clay diyas. That night, sitting up on the terrace, Aaji told us an unforgettable old story.',
        audio_url: '/demo/audio/arjun-diwali.wav',
        peaks: [0.99, 0.85, 0.77, 0.8, 0.81, 0.08, 0.62, 0.67, 0.89, 0.64, 0.88, 0.64, 0.72, 0.85, 0.82, 0.81, 0.48, 0.16, 0.23, 0.69, 0.97, 0.68, 0.58, 0.59, 0.53, 0.78, 0.57, 0.59, 1.0, 0.58, 0.86, 0.57, 0.63, 0.49, 0.37, 0.11],
        cloned: false,
        note: 'Real Marathi Sarvam Bulbul narration — live mode translates & clones into your language.',
      },
    ],
    unheard: true,
    prism_tone: 'festive',
    cloned_preview: true,
  },
]

export const DEMO_SEED_REPLIES: Record<string, ThreadReply[]> = {
  'room:demo-nani': [
    {
      id: 'dr-nani-1',
      kind: 'reaction',
      author_id: 'demo-nani',
      author_name: 'Nani',
      reaction: '🙏',
      text_content: null,
      audio_url: null,
      created_at: '2026-12-26T17:12:00Z',
    },
    {
      id: 'dr-nani-2',
      kind: 'voice',
      author_id: 'demo-nani',
      author_name: 'Nani',
      reaction: null,
      text_content: null,
      audio_url: '/nani-demo.wav',
      duration_ms: 13280,
      peaks: [0.91, 0.35, 0.56, 0.96, 0.57, 0.73, 0.8, 0.88, 0.64, 0.53, 0.63, 0.12, 0.81, 0.84, 0.65, 0.52, 0.69, 0.77, 0.68, 0.49, 0.5, 1.0, 0.8, 0.59, 0.96, 0.55, 0.75, 0.68, 0.2, 0.93, 0.77, 0.72, 0.78, 0.98, 0.69, 0.42],
      language: 'hi-IN',
      same_language: true,
      created_at: '2026-12-26T17:18:00Z',
    },
  ],
  'room:demo-dadu': [
    {
      id: 'dr-dadu-1',
      kind: 'reaction',
      author_id: 'demo-mayank',
      author_name: 'Mayank',
      reaction: '🥹',
      text_content: null,
      audio_url: null,
      created_at: '2026-12-27T09:10:00Z',
    },
  ],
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
    id: 'demo-hl-postcard',
    title: 'Shimla Postcard to Home',
    doc_kind: 'postcard',
    source_language: 'en-IN',
    year_label: '1989',
    photo_url: '/demo/vintage-postcard.jpg',
    extracted_text:
      'Shimla — October 1989\n\nSending warm greetings from the misty hills. The postman brought your letter just as the evening tea arrived. Keep Dadu’s radio safe until we return!\n\n— With love, Garg Parivaar',
    translations: {
      'hi-IN':
        'शिमला — अक्टूबर 1989\n\nधुंधली पहाड़ियों से ढेर सारा प्यार। ठीक शाम की चाय के समय डाकिया आपकी चिट्ठी लेकर आया। हमारे लौटने तक दादू का रेडियो सँभालकर रखना!\n\n— सस्नेह, गर्ग परिवार',
    },
    audio_url: '/demo/audio/postcard-1989.wav',
    audio_peaks: [1.0, 0.62, 0.45, 0.66, 0.96, 0.8, 0.69, 0.57, 0.35, 0.08, 0.96, 0.92, 0.82, 0.56, 0.66, 0.66, 0.74, 0.43, 0.08, 0.95, 0.75, 0.85, 0.86, 0.73, 0.49, 0.82, 0.57, 0.71, 0.56, 0.67, 0.28, 0.08, 0.89, 0.79, 0.56, 0.29],
    prism: { doc_kind: 'postcard', tone: 'nostalgic', confidence: 0.96, provider: 'sarvam-prism' },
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
  {
    id: 'demo-hl-radio',
    title: 'Dadu’s 1983 Match Diary',
    doc_kind: 'letter',
    source_language: 'hi-IN',
    year_label: '1983',
    photo_url: '/demo/dadu-radio.jpg',
    extracted_text:
      '25 जून 1983 —\nआज रेडियो के पास पूरा मोहल्ला बैठा था। आख़िरी ओवर में बिजली चली गई, पर ख़ुशी की आवाज़ें आधी रात तक गली में गूँजती रहीं।',
    translations: {
      'en-IN':
        '25 June 1983 —\nThe entire neighbourhood sat around the radio today. The power went out in the final over, yet the cheers echoed down the lane until midnight.',
    },
    audio_url: '/demo/audio/dadu-radio.wav',
    audio_peaks: [0.81, 0.73, 0.78, 0.79, 0.61, 0.32, 0.96, 0.68, 0.65, 0.85, 0.8, 0.79, 0.68, 0.48, 0.71, 0.62, 0.74, 0.21, 0.08, 0.84, 1.0, 0.8, 0.44, 0.83, 0.61, 0.73, 0.7, 0.14, 0.67, 0.9, 0.73, 0.78, 0.83, 0.89, 0.51, 0.16],
    prism: { doc_kind: 'letter', tone: 'celebratory', confidence: 0.93, provider: 'sarvam-prism' },
  },
]
