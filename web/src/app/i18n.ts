export const LANGUAGES = [
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'ta-IN', label: 'தமிழ்' },
  { code: 'te-IN', label: 'తెలుగు' },
  { code: 'bn-IN', label: 'বাংলা' },
  { code: 'mr-IN', label: 'मराठी' },
  { code: 'gu-IN', label: 'ગુજરાતી' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ' },
  { code: 'ml-IN', label: 'മലയാളം' },
  { code: 'pa-IN', label: 'ਪੰਜਾਬੀ' },
  { code: 'en-IN', label: 'English' },
]

type Copy = {
  asked: string
  listen: string
  consentYes: string
  consentNo: string
  consentPrompt: string
  tapStart: string
  tapStop: string
  redo: string
  send: string
  sending: string
  sent: string
  join: string
  micDenied: string
  translated: string
}

const PACKS: Record<string, Copy> = {
  'hi-IN': {
    asked: 'ने आपसे पूछा',
    listen: 'सवाल सुनें',
    consentYes: 'हाँ, मेरी आवाज़ इस्तेमाल करें',
    consentNo: 'नहीं, सिर्फ़ मूल रिकॉर्डिंग',
    consentPrompt: 'क्या हम आपकी आवाज़ से अनुवाद सुना सकते हैं? हम सिर्फ़ वही बोलेंगे जो आपने कहा।',
    tapStart: 'बोलना शुरू करें',
    tapStop: 'रोकें',
    redo: 'फिर से बोलें',
    send: 'भेजें',
    sending: 'भेजा जा रहा है…',
    sent: 'आपकी बात पहुँच गई।',
    join: 'कॉल में जुड़ें',
    micDenied: 'माइक्रोफ़ोन की अनुमति चाहिए।',
    translated: 'अनुवाद',
  },
  'ta-IN': {
    asked: 'உங்களிடம் கேட்டார்',
    listen: 'கேள்வியைக் கேளுங்கள்',
    consentYes: 'ஆம், என் குரலைப் பயன்படுத்துங்கள்',
    consentNo: 'வேண்டாம், அசல் பதிவு மட்டும்',
    consentPrompt: 'நீங்கள் சொன்னதை மட்டும் மொழிபெயர்த்து உங்கள் குரலில் கேட்கலாமா?',
    tapStart: 'பேசத் தொடங்குங்கள்',
    tapStop: 'நிறுத்துங்கள்',
    redo: 'மீண்டும் பேசுங்கள்',
    send: 'அனுப்புங்கள்',
    sending: 'அனுப்பப்படுகிறது…',
    sent: 'உங்கள் பதில் சென்றடைந்தது.',
    join: 'அழைப்பில் சேரவும்',
    micDenied: 'மைக்ரோஃபோன் அனுமதி தேவை.',
    translated: 'மொழிபெயர்ப்பு',
  },
  'en-IN': {
    asked: 'asked you',
    listen: 'Listen to the question',
    consentYes: 'Yes, you may use my voice',
    consentNo: 'No, keep the original recording',
    consentPrompt: 'May we play a translation in your voice? It will only speak what you said.',
    tapStart: 'Tap to start speaking',
    tapStop: 'Tap to stop',
    redo: 'Record again',
    send: 'Send',
    sending: 'Sending…',
    sent: 'Your answer has been sent.',
    join: 'Join call',
    micDenied: 'Microphone permission is needed.',
    translated: 'Translated',
  },
}

export function copyFor(language: string): Copy {
  return PACKS[language] || PACKS['hi-IN']
}
