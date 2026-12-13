// Google Ads conversion tracking (spec: "Google Ads tracking spec for ElPasoTrafficTicket.com").
// Fill in each label from Google Ads → Goals → Conversions → (action) → Tag setup → "Use Google tag" → the send_to value after the slash.
// An empty label means that conversion is not sent (the tag still loads and call tracking still works).
export const ADS = {
  id: 'AW-1069024637',
  phone: { label: 'UVDlCM2D8m0Q_Yrg_QM', number: '915-503-1600' }, // website call conversion (number swap + 60s calls)
  labels: {
    purchase: '',   // Paid hire — Chuy checkout or /fight-my-ticket/ checkout completed
    lookup: '',     // Look me up — lookup form submitted or Chuy lookup run
    phone_tap: '',  // any tel: link tapped
    sms_tap: '',    // any sms: link tapped
    chat_start: '', // first message sent to Chuy
  },
};
