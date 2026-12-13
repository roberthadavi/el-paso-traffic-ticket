// Google Ads conversion tracking (spec: "Google Ads tracking spec for ElPasoTrafficTicket.com").
// Fill in each label from Google Ads → Goals → Conversions → (action) → Tag setup → "Use Google tag" → the send_to value after the slash.
// An empty label means that conversion is not sent (the tag still loads and call tracking still works).
export const ADS = {
  id: 'AW-1069024637',
  phone: { label: 'UVDlCM2D8m0Q_Yrg_QM', number: '915-503-1600' }, // website call conversion (number swap + 60s calls)
  labels: {
    purchase: 'Dr3FCIy6uMsdEP2K4P0D',   // Paid hire — Chuy checkout or /fight-my-ticket/ checkout completed
    lookup: 'FHmVCI-6uMsdEP2K4P0D',     // Look me up — lookup form submitted or Chuy lookup run
    phone_tap: 'n378CJK6uMsdEP2K4P0D',  // any tel: link tapped
    sms_tap: 'pDEtCJW6uMsdEP2K4P0D',    // any sms: link tapped
    chat_start: '6JnjCKClwMsdEP2K4P0D', // first message sent to Chuy
  },
};
