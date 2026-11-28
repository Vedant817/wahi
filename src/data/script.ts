export const SAMPLE_UTTERANCE =
  "Didi, wahi red blouse, Diwali wala, bas waist thoda loose, peela nahi, peepal wale ke peeche, kal shaam, Raju ko mat bhejna.";

export const COLOUR_CORRECTION = "peela hi, maroon nahi";
export const TIME_CORRECTION = "shaam nahi, dopahar";
export const CONFIRM = "theek hai";
export const WORKER_HAAN = "haan";
export const MUMMY = "mummy";
export const JOB_KURTA = "kurta";
export const JOB_BLOUSE = "blouse";

export const BED_MISHEAR =
  "Didi, wahi bed blouse, Diwali wala, bas waist thoda loose, peela nahi, peepal wale ke peeche, kal shaam, Raju ko mat bhejna.";

export const WEST_ACCENT =
  "Didi, wahi red blouse, Diwali wala, bas west thoda loose, peela nahi, peepal wale ke peeche, kal shaam, Raju ko mat bhejna.";

export const ENGLISH_ORDER =
  "Same red blouse, the Diwali one, waist a little loose, not the yellow one, behind the peepal tree, tomorrow evening, don't send Raju.";

export const MUMMY_ORDER = "Wahi kurta, thoda loose, kal dopahar.";

export const P = {
  confirm: "भेज दूँ?",
  repair: "फिर से, सिर्फ़ वो एक बात।",
  colour: "लाल या मरून? सुनाई नहीं दिया।",
  waist: "वेस्ट, कपड़े का नाप?",
  speaker: "प्रिया की बात, या घर के किसी और की?",
  job: "ब्लाउज़ वाला, या कुर्ता?",
  worker: "हाँ बोलो, या एक बात सुधार दो।",
  offline: "नेटवर्क नहीं है। सलीम को तब सुनाएँगे जब सिग्नल आएगा।",
  sent: "सलीम को कॉल जा रही है।",
  queued: "कॉल का इंतज़ार है। सिग्नल आते ही बजेगी।",
  noSpeech: "कुछ सुनाई नहीं दिया। फिर से बोलिए।",
  noProblem: "ठीक है, जब बोलो तब भेजेंगे।",
  callEnded: "ठीक है, कल शाम।",
  yesNo: "हाँ, या नहीं?",
  again: "समझ नहीं आया। फिर से बोलिए।",
  listen: "बोलिए…",
  hearing: "सुन रहे हैं",
  send: "भेज दो",
  stop: "रोको",
  done: "हो गया",
} as const;

export const EN = {
  confirm: "Shall I send it?",
  repair: "Again, just that one thing.",
  colour: "Red or maroon? I didn't catch it.",
  waist: "Waist, the garment measurement?",
  speaker: "Is this Priya, or someone else at home?",
  job: "The blouse, or the kurta?",
  worker: "Yes, tell me, or correct one thing.",
  offline: "No network. Salim will hear it when the signal returns.",
  sent: "Calling Salim.",
  queued: "The call is waiting. It will ring when the signal returns.",
  noSpeech: "I didn't hear anything. Please say it again.",
  noProblem: "Okay, we'll send it when you're ready.",
  callEnded: "Okay, tomorrow evening.",
  yesNo: "Yes, or no?",
  again: "I didn't understand. Please say it again.",
  listen: "Speak…",
  hearing: "Listening",
  send: "Send it",
  stop: "Stop",
  done: "Done",
} as const;

export const SCRIPTED_ANSWERS = {
  order: SAMPLE_UTTERANCE,
  repair: COLOUR_CORRECTION,
  confirm: CONFIRM,
  worker: WORKER_HAAN,
  speaker: MUMMY,
  job: JOB_BLOUSE,
  colour: "laal",
} as const;

