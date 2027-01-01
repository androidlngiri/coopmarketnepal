import { ALL_ORG_TYPES } from '../../shared/organization-types';

export type Lang = 'ne' | 'en';

export const STATUS_LABELS: Record<string, { ne: string; en: string }> = {
  pending_otp: { ne: 'OTP प्रमाणीकरण बाँकी', en: 'Pending OTP' },
  pending_review: { ne: 'लाइभ (स्व-घोषित) · प्रमाणीकरण बाँकी', en: 'Live (Self-Listed) · Doc Review Pending' },
  approved: { ne: 'स्वीकृत', en: 'Approved' },
  rejected: { ne: 'अस्वीकृत', en: 'Rejected' },
  suspended: { ne: 'निलम्बित', en: 'Suspended' },
  inactive: { ne: 'निष्क्रिय', en: 'Inactive' },
  pending: { ne: 'प्रतीक्षारत', en: 'Pending' },
  confirmed: { ne: 'पुष्टि भएको', en: 'Confirmed' },
  processing: { ne: 'तयारी हुँदैछ', en: 'Processing' },
  ready_for_dispatch: { ne: 'पठाउन तयार', en: 'Ready for Dispatch' },
  shipped: { ne: 'पठाइसकियो', en: 'Shipped' },
  delivered: { ne: 'डेलिभरी सम्पन्न', en: 'Delivered' },
  cancelled: { ne: 'रद्द गरिएको', en: 'Cancelled' },
  returned: { ne: 'फिर्ता गरिएको', en: 'Returned' },
  refunded: { ne: 'रकम फिर्ता', en: 'Refunded' },
  draft: { ne: 'मस्यौदा', en: 'Draft' },
  published: { ne: 'प्रकाशित', en: 'Published' },
  archived: { ne: 'अभिलेखित', en: 'Archived' },
  trial: { ne: 'परीक्षण अवधि', en: 'Trial' },
  active: { ne: 'सक्रिय', en: 'Active' },
  expired: { ne: 'म्याद समाप्त', en: 'Expired' },
  submitted: { ne: 'पेश गरिएको', en: 'Submitted' },
  verified: { ne: 'प्रमाणित', en: 'Verified' },
  failed: { ne: 'असफल', en: 'Failed' },
  in_stock: { ne: 'स्टकमा उपलब्ध', en: 'In Stock' },
  out_of_stock: { ne: 'स्टक समाप्त', en: 'Out of Stock' },
  preorder: { ne: 'अग्रिम अर्डर', en: 'Pre-order' },
  discontinued: { ne: 'बन्द गरिएको', en: 'Discontinued' },
  // B2B Quotation, Bulk Order & Negotiation statuses
  requested: { ne: 'कोटेशन माग गरिएको', en: 'Requested' },
  quoted: { ne: 'कोटेशन प्राप्त', en: 'Quoted' },
  revised: { ne: 'परिमार्जित', en: 'Revised' },
  accepted: { ne: 'स्वीकृत', en: 'Accepted' },
  converted: { ne: 'थोक अर्डरमा रूपान्तरित', en: 'Converted to Bulk Order' },
  seller_revised: { ne: 'विक्रेता परिमार्जन', en: 'Seller Revised' },
  buyer_revised: { ne: 'क्रेता परिमार्जन', en: 'Buyer Revised' },
  in_production: { ne: 'उत्पादन/तयारी चरण', en: 'In Production' },
  dispatched: { ne: 'ढुवानी पठाइएको', en: 'Dispatched' },
  open: { ne: 'वार्ता खुला', en: 'Open' },
  countered: { ne: 'काउन्टर प्रस्ताव', en: 'Countered' },
  agreed: { ne: 'सहमति भएको', en: 'Agreed' },
  closed: { ne: 'बन्द भएको', en: 'Closed' },
  prepared: { ne: 'तयार पारिएको', en: 'Prepared' },
  opened: { ne: 'खोलिएको', en: 'Opened' },
  sent: { ne: 'पठाइएको', en: 'Sent' },
};

export const COOP_TYPES: Record<string, { ne: string; en: string }> = Object.fromEntries(
  ALL_ORG_TYPES.map((item) => [item.value, { ne: item.ne, en: item.en }])
);

export function labelFor(map: Record<string, { ne: string; en: string }>, key: string, lang: Lang): string {
  return map[key]?.[lang] || key;
}

export const DICT = {
  brand: { ne: 'सहकारी बजार नेपाल', en: 'Sahakari Bazar Nepal' },
  brandShort: { ne: 'सहकारी बजार', en: 'Sahakari Bazar' },
  fullPlatformTitle: {
    ne: 'सहकारी बजार नेपाल — संस्था, समूह तथा घरैका उत्पादकहरूको साझा मञ्च',
    en: 'Sahakari Bazar Nepal — Marketplace for Cooperatives, Groups & Home-Based Producers',
  },
  navMarketplace: { ne: 'बजार', en: 'Marketplace' },
  navCooperatives: { ne: 'संस्था तथा उत्पादकहरू', en: 'Directory' },
  navSocialImpact: { ne: 'सामाजिक योगदान', en: 'Social Impact' },
  navTrackOrder: { ne: 'अर्डर ट्र्याक', en: 'Track Order' },
  navRegisterCoop: { ne: 'पसल खोल्नुहोस्', en: 'Start Selling' },
  navSignIn: { ne: 'प्रवेश', en: 'Sign In' },
  navDashboard: { ne: 'ड्यासबोर्ड', en: 'Dashboard' },
  navAccount: { ne: 'मेरो खाता', en: 'Account' },
  cart: { ne: 'कार्ट', en: 'Cart' },
  checkout: { ne: 'चेकआउट', en: 'Checkout' },
  addToCart: { ne: 'कार्टमा थप्नुहोस्', en: 'Add to Cart' },
  outOfStock: { ne: 'स्टक समाप्त', en: 'Out of Stock' },
  inStock: { ne: 'स्टकमा उपलब्ध', en: 'In Stock' },
  searchPlaceholder: {
    ne: 'उत्पादन, घरमै बनाइएका वस्तु, उत्पादक वा जिल्ला खोज्नुहोस्...',
    en: 'Search products, homemade goods, producers, or districts...',
  },
  heroTitle: {
    ne: 'नेपालका सहकारी र स्थानीय उत्पादकहरूको साझा डिजिटल बजार',
    en: 'Nepal’s Digital Marketplace for Cooperatives & Local Producers',
  },
  heroSubtitle: {
    ne: 'बिचौलिया बिना, उत्पादकलाई उचित मूल्य र क्रेतालाई विश्वसनीय स्थानीय वस्तु। सहकारी संस्था, कृषक/महिला समूह र घरेलु उत्पादकसँग खुद्रा तथा थोक (B2B) व्यापारका लागि सिधै जोडिनुहोस्।',
    en: 'No middlemen — fair value for producers and authentic local goods for buyers. Connect directly with cooperatives, community groups, and home-based makers for retail and B2B wholesale.',
  },
  exploreMarketplace: { ne: 'स्थानीय उत्पादन किन्नुहोस्', en: 'Shop Local Products' },
  openCoopStore: { ne: 'आफ्नो उत्पादन बेच्नुहोस्', en: 'Sell Your Products' },
  featuredCooperatives: { ne: 'साझेदार सहकारी, समूह र उत्पादकहरू', en: 'Partner Cooperatives, Groups & Producers' },
  featuredProducts: { ne: 'विशेष स्थानीय तथा घरेलु उत्पादनहरू', en: 'Featured Local & Homemade Products' },
  allCategories: { ne: 'सबै वर्गहरू', en: 'All Categories' },
  viewStore: { ne: 'पसल हेर्नुहोस्', en: 'Visit Store' },
  save: { ne: 'सुरक्षित गर्नुहोस्', en: 'Save' },
  cancel: { ne: 'रद्द गर्नुहोस्', en: 'Cancel' },
  loading: { ne: 'लोड हुँदैछ...', en: 'Loading...' },
  guestCheckoutNote: {
    ne: 'खाता नखोली नै अतिथि खरिद (Guest Checkout) गर्न सकिन्छ।',
    en: 'No registration required — complete your purchase quickly as a guest.',
  },
};

export function t(key: keyof typeof DICT, lang: Lang): string {
  return DICT[key][lang];
}
