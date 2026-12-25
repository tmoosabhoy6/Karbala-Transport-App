import { createContext, useContext } from 'react';
import { driver, program, vehicle } from '../shared/catalog.ts';

export type Lang = 'en' | 'ar';

const en = {
  app: 'Karbala Transport',
  tabs: { today: 'Day plan', followup: 'Follow-up', airport: 'Arrivals & departures', departures: 'Departure images', atraf: 'Atraf', subvenue: 'Sub-venue', private: 'Private', faiz: 'Faiz vehicles', accounts: 'Accounts' },
  short: { today: 'Day', followup: 'Track', airport: 'Airport', departures: 'Images', atraf: 'Atraf', subvenue: 'Najaf', private: 'Private', faiz: 'Faiz', accounts: 'Accounts' },
  arrivals: 'Arrivals', departures: 'Departures', arrival: 'Arrival', departure: 'Departure',
  atrafK: 'Karbala Atraf', atrafB: 'Baghdad Atraf', musayyab: 'Musayyab', kn: 'Karbala → Najaf', nk: 'Najaf → Karbala', withTransport: 'pax with transport',
  planHint: 'The Sub-venue tab plans which tour rides in which vehicle.',
  cancelled: 'Cancelled', flightCancelled: 'This flight is cancelled. It needs no vehicles.', cancelFlight: 'Cancel flight', uncancel: 'Undo',
  privateBooking: 'Private booking',
  ports: { BA: 'Baghdad airport', NA: 'Najaf airport', SF: 'Safwan', OT: 'Other' } as Record<string, string>,
  pax: 'pax', vehicles: 'vehicles', today: 'Today', tomorrow: 'Tomorrow', yesterday: 'Yesterday',
  dispatchPax: 'Dispatch pax', stale: 'Data may be out of date. Check the source before dispatch.',
  synced: 'Synced', syncing: 'Syncing…', syncNow: 'Sync now', lastSync: (s: string) => `NKERP ${s}`, syncProblem: 'Sync problem',
  justNow: 'just now', ago: (n: number, u: string) => `${n} ${u} ago`, min: 'min', h: 'h',
  addVehicle: 'Add vehicle', addAnother: 'Add another vehicle', save: 'Save', saving: 'Saving…', saved: 'Saved', cancel: 'Cancel', remove: 'Remove',
  edit: 'Edit', booked: 'Booked', open: 'Needs vehicles', needsTime: 'Needs a flight time',
  vehicle: 'Vehicle', qty: 'How many', driver: 'Driver', programLabel: 'Price row', price: 'Price per vehicle', listPrice: 'List price',
  typePrice: 'Type the price', nida: 'Nida', nidaPer: 'Nida per vehicle', carries: 'Carries', allTours: 'All tours', note: 'Note',
  notePh: 'Optional, goes on the order', amount: 'Amount', total: 'Total', dayTotal: 'Booked today',
  flight: 'Flight', flightAt: 'Flight', leaves: 'Leaves Karbala', lands: 'Lands', nkerpTimes: 'NKERP has',
  searchGoogle: 'Search Google', setTime: 'Set time', timePh: 'e.g. 6:25 am', clearTime: 'Use NKERP time', typedTime: 'typed',
  needsTimeHelp: 'The tours on this flight have different times in NKERP. Check the flight on Google and type the real time.',
  noFlight: 'No flight', tours: 'Tours', group: 'Group', tourIds: 'Tour IDs', route: 'Route', time: 'Time', notes: 'Notes',
  fromKrb: 'Pax from KRB - 25', fromNkerp: 'From NKERP', typed: 'Typed in the app',
  whatsapp: 'WhatsApp order', copy: 'Copy', copied: 'Copied', openWhatsApp: 'Open WhatsApp', everyone: 'Everyone',
  orderFor: 'Order for', messageLang: 'Message in',
  nothingDay: 'Nothing scheduled for this day.', nothingDayHelp: 'NKERP and KRB - 25 have no movements on this date. Private bookings and Musayyab can still be added.',
  nothingSection: 'Nothing here on this day.',
  stillOpen: (n: number) => `${n} still need${n === 1 ? 's' : ''} vehicles`, allBooked: 'Everything is booked',
  musayyabHelp: 'Musayyab is typed by hand: enter the pax and the vehicles.',
  addMusayyab: 'Add Musayyab trip', paxCount: 'Pax',
  newPrivate: 'New private booking', privateHelp: 'Car, people, driver and price. Tour ID is optional.', namePh: 'Who or which group',
  tourIdPh: 'Optional', routePh: 'e.g. K-N-K', create: 'Add booking',
  accountsTitle: 'Accounts', accountsHelp: 'Every booked vehicle in the accounts sheet format. Type the voucher numbers, then print.',
  from: 'From', to: 'To', print: 'Print PDF', voucherPh: 'Voucher', voucherAll: 'Voucher for the whole day', apply: 'Apply',
  missingPrices: (n: number) => `${n} line${n === 1 ? '' : 's'} still need a price`, noRows: 'No vehicles booked in these dates.',
  rows: 'lines', grandTotal: 'Total IQD', loading: 'Loading…',
  prices: 'Prices', pricesHelp: "Haji Ammar's list, thousands of IQD per vehicle. Other drivers are priced on each booking.",
  resetPrices: 'Restore the printed list', nidaRates: 'Nida per vehicle (IQD)', close: 'Close',
  errorSave: 'Could not save: ', offline: 'Cannot reach the server. Changes are not saved until it answers.',
  log: 'Activity', sheet: 'Accounts sheet', dayView: 'Open day plan',
  section: { airport: 'Airport', atraf: 'Atraf', subvenue: 'Sub-venue', private: 'Private' } as Record<string, string>,
  stampBooked: 'BOOKED',
  priceMissing: 'price needed',
  splitHelp: 'Untick tours that ride in another vehicle.',
  comingDays: 'Coming days', vehiclesTitle: 'Vehicles', nothingComing: 'Nothing booked in the coming days.',
  pickupTime: 'Pickup time', pickupClear: 'Use the worked-out time', pickupNone: 'No time yet. Type one and it goes on the order.',
  pickupAuto: (s: string) => `Worked out as ${s}. Type a time to put your own on the order.`,
  amirPer: 'USD per vehicle', amirRates: 'مع زيارة الامير per vehicle (USD)',
  orderEdited: 'Edited by hand', orderStale: 'The bookings changed after this message was edited.', orderReset: 'Rebuild from bookings',
  orderHelp: 'Type in the message to change it. Your wording is saved for this day.',
};

type Strings = typeof en;

const ar: Strings = {
  app: 'نقل كربلاء',
  tabs: { today: 'برنامج اليوم', followup: 'المتابعة', airport: 'الاستلام والمغادرة', departures: 'صور المغادرة', atraf: 'اطراف', subvenue: 'كربلاء ← النجف', private: 'حجز خاص', faiz: 'سيارات الفيض', accounts: 'الحسابات' },
  short: { today: 'اليوم', followup: 'متابعة', airport: 'المطار', departures: 'صور', atraf: 'اطراف', subvenue: 'نجف', private: 'خاص', faiz: 'الفيض', accounts: 'الحسابات' },
  arrivals: 'الاستلام', departures: 'المغادرة', arrival: 'استلام', departure: 'مغادرة',
  atrafK: 'اطراف كربلاء', atrafB: 'برنامج بغداد', musayyab: 'أولاد مسلم', kn: 'كربلاء ← النجف', nk: 'النجف ← كربلاء', withTransport: 'زائر مع النقل',
  planHint: 'توزيع المجموعات على السيارات في قسم كربلاء ← النجف.',
  cancelled: 'ملغاة', flightCancelled: 'هذه الرحلة ملغاة ولا تحتاج إلى سيارات.', cancelFlight: 'إلغاء الرحلة', uncancel: 'تراجع',
  privateBooking: 'حجز خاص',
  ports: { BA: 'مطار بغداد', NA: 'مطار النجف', SF: 'سفوان', OT: 'أخرى' },
  pax: 'زائر', vehicles: 'مركبات', today: 'اليوم', tomorrow: 'غداً', yesterday: 'أمس',
  dispatchPax: 'ركاب النقل', stale: 'قد تكون البيانات قديمة. تحقق من المصدر قبل إرسال المركبات.',
  synced: 'متزامن', syncing: 'جارٍ التحديث…', syncNow: 'تحديث الآن', lastSync: (s) => `NKERP ${s}`, syncProblem: 'مشكلة في التحديث',
  justNow: 'الآن', ago: (n, u) => `قبل ${n} ${u}`, min: 'د', h: 'س',
  addVehicle: 'إضافة مركبة', addAnother: 'إضافة مركبة أخرى', save: 'حفظ', saving: 'جارٍ الحفظ…', saved: 'تم الحفظ', cancel: 'إلغاء', remove: 'حذف',
  edit: 'تعديل', booked: 'محجوز', open: 'بحاجة إلى مركبات', needsTime: 'بحاجة إلى وقت الرحلة',
  vehicle: 'المركبة', qty: 'العدد', driver: 'السائق', programLabel: 'البرنامج', price: 'السعر للمركبة', listPrice: 'سعر القائمة',
  typePrice: 'اكتب السعر', nida: 'نداء', nidaPer: 'نداء للمركبة', carries: 'الركاب', allTours: 'كل المجموعات', note: 'ملاحظة',
  notePh: 'اختياري، يظهر في الطلب', amount: 'المبلغ', total: 'المجموع', dayTotal: 'محجوز اليوم',
  flight: 'الرحلة', flightAt: 'الرحلة', leaves: 'الخروج من كربلاء', lands: 'الهبوط', nkerpTimes: 'في NKERP',
  searchGoogle: 'بحث في Google', setTime: 'تثبيت الوقت', timePh: 'مثال 6:25 am', clearTime: 'وقت NKERP', typedTime: 'مكتوب',
  needsTimeHelp: 'أوقات المجموعات على هذه الرحلة مختلفة في NKERP. ابحث عن الرحلة في Google واكتب الوقت الصحيح.',
  noFlight: 'بدون رحلة', tours: 'المجموعات', group: 'المجموعة', tourIds: 'أرقام الجولات', route: 'المسار', time: 'الوقت', notes: 'ملاحظات',
  fromKrb: 'العدد من KRB - 25', fromNkerp: 'من NKERP', typed: 'مكتوب في التطبيق',
  whatsapp: 'طلب واتساب', copy: 'نسخ', copied: 'تم النسخ', openWhatsApp: 'فتح واتساب', everyone: 'الكل',
  orderFor: 'الطلب إلى', messageLang: 'لغة الرسالة',
  nothingDay: 'لا يوجد برنامج لهذا اليوم.', nothingDayHelp: 'لا توجد حركات في NKERP أو KRB - 25 لهذا التاريخ. يمكن إضافة حجز خاص أو أولاد مسلم.',
  nothingSection: 'لا يوجد شيء هنا في هذا اليوم.',
  stillOpen: (n) => `${n} بحاجة إلى مركبات`, allBooked: 'كل شيء محجوز',
  musayyabHelp: 'أولاد مسلم يُكتب يدوياً: أدخل العدد والمركبات.',
  addMusayyab: 'إضافة رحلة أولاد مسلم', paxCount: 'العدد',
  newPrivate: 'حجز خاص جديد', privateHelp: 'المركبة والعدد والسائق والسعر. رقم الجولة اختياري.', namePh: 'الاسم أو المجموعة',
  tourIdPh: 'اختياري', routePh: 'مثال K-N-K', create: 'إضافة الحجز',
  accountsTitle: 'الحسابات', accountsHelp: 'كل المركبات المحجوزة بصيغة ورقة الحسابات. اكتب أرقام الوصولات ثم اطبع.',
  from: 'من', to: 'إلى', print: 'طباعة PDF', voucherPh: 'الوصل', voucherAll: 'وصل لكل اليوم', apply: 'تطبيق',
  missingPrices: (n) => `${n} بحاجة إلى سعر`, noRows: 'لا توجد مركبات محجوزة في هذه التواريخ.',
  rows: 'سطر', grandTotal: 'المجموع بالدينار', loading: 'جارٍ التحميل…',
  prices: 'الأسعار', pricesHelp: 'قائمة حجي عمار بالألف دينار للمركبة. باقي السائقين يُسعَّرون في كل حجز.',
  resetPrices: 'استعادة القائمة المطبوعة', nidaRates: 'النداء للمركبة (دينار)', close: 'إغلاق',
  errorSave: 'تعذّر الحفظ: ', offline: 'لا يمكن الوصول إلى الخادم. لن تُحفظ التغييرات حتى يعود.',
  log: 'النشاط', sheet: 'ورقة الحسابات', dayView: 'برنامج اليوم',
  section: { airport: 'المطار', atraf: 'اطراف', subvenue: 'كربلاء ← النجف', private: 'خاص' },
  stampBooked: 'محجوز',
  priceMissing: 'بحاجة إلى سعر',
  splitHelp: 'أزل العلامة عن المجموعات التي تركب مركبة أخرى.',
  comingDays: 'الأيام القادمة', vehiclesTitle: 'المركبات', nothingComing: 'لا يوجد شيء في الأيام القادمة.',
  pickupTime: 'وقت السيارة', pickupClear: 'استخدام الوقت المحسوب', pickupNone: 'لا يوجد وقت. اكتب الوقت ليظهر في الطلب.',
  pickupAuto: (s) => `الوقت المحسوب ${s}. اكتب وقتاً ليظهر في الطلب.`,
  amirPer: 'دولار للمركبة', amirRates: 'مع زيارة الامير للمركبة (دولار)',
  orderEdited: 'معدّل يدوياً', orderStale: 'تغيّرت الحجوزات بعد تعديل هذه الرسالة.', orderReset: 'إعادة الإنشاء من الحجوزات',
  orderHelp: 'اكتب في الرسالة لتعديلها. يُحفظ تعديلك لهذا اليوم.',
};

export const STRINGS = { en, ar };
export type T = Strings;

export const LangCtx = createContext<{ lang: Lang; t: T }>({ lang: 'en', t: en });
export const useT = () => useContext(LangCtx);

export const vName = (id: string, lang: Lang) => (lang === 'ar' ? vehicle(id).ar : vehicle(id).en);
export const pName = (id: string, lang: Lang) => (lang === 'ar' ? program(id).ar : program(id).en);
/** Drivers are always shown in Arabic (how the desk knows them); English is added beside it in English mode. */
export const dName = (id: string) => driver(id).ar;
export const dNameEn = (id: string) => driver(id).en;
