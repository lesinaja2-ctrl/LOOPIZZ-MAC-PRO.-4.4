// Official non-AI Quran translation editions sourced from fawazahmed0/quran-api
export interface OfficialQuranTranslation {
  id: string;
  language: string;
  author: string;
  direction: 'ltr' | 'rtl';
  label: string;
}

export const OFFICIAL_QURAN_TRANSLATIONS: OfficialQuranTranslation[] = [
  {
    "id": "ace-tgkhmahjiddinju",
    "language": "Achinese",
    "author": "Tgk. H. Mahjiddin Jusuf",
    "direction": "ltr",
    "label": "Achinese — Tgk. H. Mahjiddin Jusuf"
  },
  {
    "id": "aar-sheikhmahmoudab",
    "language": "Afar",
    "author": "Sheikh Mahmoud Abdel Qader Hamz And Group Of Scholars",
    "direction": "ltr",
    "label": "Afar — Sheikh Mahmoud Abdel Qader Hamz And Group Of Scholars"
  },
  {
    "id": "afr-imammabaker",
    "language": "Afrikaans",
    "author": "Imam M. A. Baker",
    "direction": "ltr",
    "label": "Afrikaans — Imam M. A. Baker"
  },
  {
    "id": "sqi-fetimehdiu",
    "language": "Albanian",
    "author": "Feti Mehdiu",
    "direction": "ltr",
    "label": "Albanian — Feti Mehdiu"
  },
  {
    "id": "sqi-hasanefendinahi",
    "language": "Albanian",
    "author": "Hasan Efendi Nahi",
    "direction": "ltr",
    "label": "Albanian — Hasan Efendi Nahi"
  },
  {
    "id": "sqi-hassannahi",
    "language": "Albanian",
    "author": "Hassan Nahi",
    "direction": "ltr",
    "label": "Albanian — Hassan Nahi"
  },
  {
    "id": "sqi-sherifahmeti",
    "language": "Albanian",
    "author": "Sherif Ahmeti",
    "direction": "ltr",
    "label": "Albanian — Sherif Ahmeti"
  },
  {
    "id": "sqi-unknown",
    "language": "Albanian",
    "author": "Unknown",
    "direction": "ltr",
    "label": "Albanian — Unknown"
  },
  {
    "id": "amh-muhammedsadiqan",
    "language": "Amharic",
    "author": "Muhammed Sadiq And Muhammed Sani Habib",
    "direction": "ltr",
    "label": "Amharic — Muhammed Sadiq And Muhammed Sani Habib"
  },
  {
    "id": "ara-jalaladdinalmah",
    "language": "Arabic",
    "author": "Jalal Ad Din Al Mahalli And Jalal Ad Din As Suyuti",
    "direction": "rtl",
    "label": "Arabic — Jalal Ad Din Al Mahalli And Jalal Ad Din As Suyuti"
  },
  {
    "id": "ara-sirajtafseer",
    "language": "Arabic",
    "author": "Siraj Tafseer",
    "direction": "rtl",
    "label": "Arabic — Siraj Tafseer"
  },
  {
    "id": "ara-sirajtafseernod",
    "language": "Arabic",
    "author": "Siraj Tafseer No Diacritics",
    "direction": "rtl",
    "label": "Arabic — Siraj Tafseer No Diacritics"
  },
  {
    "id": "asm-shaykhrafeequli",
    "language": "Assamese",
    "author": "Shaykh Rafeequl Islam Habibur Rahman",
    "direction": "ltr",
    "label": "Assamese — Shaykh Rafeequl Islam Habibur Rahman"
  },
  {
    "id": "aze-alikhanmusayev",
    "language": "Azerbaijani",
    "author": "Alikhan Musayev",
    "direction": "ltr",
    "label": "Azerbaijani — Alikhan Musayev"
  },
  {
    "id": "aze-khanmusayev",
    "language": "Azerbaijani",
    "author": "Khan Musayev",
    "direction": "ltr",
    "label": "Azerbaijani — Khan Musayev"
  },
  {
    "id": "aze-vasimmammadaliy",
    "language": "Azerbaijani",
    "author": "Vasim Mammadaliyev And Ziya Bunyadov",
    "direction": "ltr",
    "label": "Azerbaijani — Vasim Mammadaliyev And Ziya Bunyadov"
  },
  {
    "id": "bam-deenmuhammad",
    "language": "Bambara",
    "author": "Deen Muhammad",
    "direction": "rtl",
    "label": "Bambara — Deen Muhammad"
  },
  {
    "id": "bam-fodisulimankant",
    "language": "Bambara",
    "author": "Fodi Suliman Kanti",
    "direction": "rtl",
    "label": "Bambara — Fodi Suliman Kanti"
  },
  {
    "id": "bam-karamobabamamad",
    "language": "Bambara",
    "author": "Karamo Baba Mamadi Jani",
    "direction": "rtl",
    "label": "Bambara — Karamo Baba Mamadi Jani"
  },
  {
    "id": "ben-abubakrzakaria",
    "language": "Bengali",
    "author": "Abu Bakr Zakaria",
    "direction": "ltr",
    "label": "Bengali — Abu Bakr Zakaria"
  },
  {
    "id": "ben-muhiuddinkhan",
    "language": "Bengali",
    "author": "Muhiuddin Khan",
    "direction": "ltr",
    "label": "Bengali — Muhiuddin Khan"
  },
  {
    "id": "ben-zohurulhoque",
    "language": "Bengali",
    "author": "Zohurul Hoque",
    "direction": "ltr",
    "label": "Bengali — Zohurul Hoque"
  },
  {
    "id": "ber-ramdaneatmansou",
    "language": "Berber",
    "author": "Ramdane At Mansour",
    "direction": "ltr",
    "label": "Berber — Ramdane At Mansour"
  },
  {
    "id": "bos-besimkorkut",
    "language": "Bosnian",
    "author": "Besim Korkut",
    "direction": "ltr",
    "label": "Bosnian — Besim Korkut"
  },
  {
    "id": "bos-korkut",
    "language": "Bosnian",
    "author": "Korkut",
    "direction": "ltr",
    "label": "Bosnian — Korkut"
  },
  {
    "id": "bos-muhamedmehanovi",
    "language": "Bosnian",
    "author": "Muhamed Mehanovic",
    "direction": "ltr",
    "label": "Bosnian — Muhamed Mehanovic"
  },
  {
    "id": "bos-mustafamlivo",
    "language": "Bosnian",
    "author": "Mustafa Mlivo",
    "direction": "ltr",
    "label": "Bosnian — Mustafa Mlivo"
  },
  {
    "id": "bos-transliterim",
    "language": "Bosnian",
    "author": "Transliterim",
    "direction": "ltr",
    "label": "Bosnian — Transliterim"
  },
  {
    "id": "bos-wwwislamhouseco",
    "language": "Bosnian",
    "author": "Www.islamhouse.com",
    "direction": "ltr",
    "label": "Bosnian — Www.islamhouse.com"
  },
  {
    "id": "bul-tzvetantheophan",
    "language": "Bulgarian",
    "author": "Tzvetan Theophanov",
    "direction": "ltr",
    "label": "Bulgarian — Tzvetan Theophanov"
  },
  {
    "id": "mya-alinuyin",
    "language": "Burmese",
    "author": "Alin U Yin",
    "direction": "ltr",
    "label": "Burmese — Alin U Yin"
  },
  {
    "id": "mya-basein",
    "language": "Burmese",
    "author": "Ba Sein",
    "direction": "ltr",
    "label": "Burmese — Ba Sein"
  },
  {
    "id": "mya-ghazimohammadha",
    "language": "Burmese",
    "author": "Ghazi Mohammad Hashim",
    "direction": "ltr",
    "label": "Burmese — Ghazi Mohammad Hashim"
  },
  {
    "id": "mya-hashimtinmyint",
    "language": "Burmese",
    "author": "Hashim Tin Myint",
    "direction": "ltr",
    "label": "Burmese — Hashim Tin Myint"
  },
  {
    "id": "cat-yousseflyoussi",
    "language": "Catalan",
    "author": "Youssef Lyoussi",
    "direction": "ltr",
    "label": "Catalan — Youssef Lyoussi"
  },
  {
    "id": "nya-alhajiyusufmuha",
    "language": "Chichewa",
    "author": "Al Haji Yusuf Muhammad Kanyamula",
    "direction": "ltr",
    "label": "Chichewa — Al Haji Yusuf Muhammad Kanyamula"
  },
  {
    "id": "nya-khaledibrahimbe",
    "language": "Chichewa",
    "author": "Khaled Ibrahim Betala",
    "direction": "ltr",
    "label": "Chichewa — Khaled Ibrahim Betala"
  },
  {
    "id": "zho-majian",
    "language": "Chinese(simplified)",
    "author": "Ma Jian",
    "direction": "ltr",
    "label": "Chinese(simplified) — Ma Jian"
  },
  {
    "id": "zho-mazhonggang",
    "language": "Chinese(simplified)",
    "author": "Ma Zhong Gang",
    "direction": "ltr",
    "label": "Chinese(simplified) — Ma Zhong Gang"
  },
  {
    "id": "zho-muhammadmakin",
    "language": "Chinese(simplified)",
    "author": "Muhammad Makin",
    "direction": "ltr",
    "label": "Chinese(simplified) — Muhammad Makin"
  },
  {
    "id": "zho-anonymousgroupo",
    "language": "Chinese(traditional)",
    "author": "Anonymous Group Of Translators",
    "direction": "ltr",
    "label": "Chinese(traditional) — Anonymous Group Of Translators"
  },
  {
    "id": "zho-majian1",
    "language": "Chinese(traditional)",
    "author": "Ma Jian",
    "direction": "ltr",
    "label": "Chinese(traditional) — Ma Jian"
  },
  {
    "id": "hrv-unknown",
    "language": "Croatian",
    "author": "Unknown",
    "direction": "ltr",
    "label": "Croatian — Unknown"
  },
  {
    "id": "ces-arnykl",
    "language": "Czech",
    "author": "A. R. Nykl",
    "direction": "ltr",
    "label": "Czech — A. R. Nykl"
  },
  {
    "id": "ces-hadiabdollahian",
    "language": "Czech",
    "author": "Hadi Abdollahian",
    "direction": "ltr",
    "label": "Czech — Hadi Abdollahian"
  },
  {
    "id": "ces-prekladihrbek",
    "language": "Czech",
    "author": "Preklad I. Hrbek",
    "direction": "ltr",
    "label": "Czech — Preklad I. Hrbek"
  },
  {
    "id": "dag-muhammadbabaght",
    "language": "Dagbani",
    "author": "Muhammad Baba Ghtobo",
    "direction": "ltr",
    "label": "Dagbani — Muhammad Baba Ghtobo"
  },
  {
    "id": "dan-hadiabdollahian",
    "language": "Danish",
    "author": "Hadi Abdollahian",
    "direction": "ltr",
    "label": "Danish — Hadi Abdollahian"
  },
  {
    "id": "dan-vandetaal",
    "language": "Danish",
    "author": "Van De Taal",
    "direction": "ltr",
    "label": "Danish — Van De Taal"
  },
  {
    "id": "prs-mawlawimuhammad",
    "language": "Dari",
    "author": "Mawlawi Muhammad Anwar Badkhashani",
    "direction": "rtl",
    "label": "Dari — Mawlawi Muhammad Anwar Badkhashani"
  },
  {
    "id": "div-officeofthepres",
    "language": "Divehi",
    "author": "Office Of The President Of Maldives",
    "direction": "rtl",
    "label": "Divehi — Office Of The President Of Maldives"
  },
  {
    "id": "nld-fredleemhuis",
    "language": "Dutch",
    "author": "Fred Leemhuis",
    "direction": "ltr",
    "label": "Dutch — Fred Leemhuis"
  },
  {
    "id": "nld-salomokeyzer",
    "language": "Dutch",
    "author": "Salomo Keyzer",
    "direction": "ltr",
    "label": "Dutch — Salomo Keyzer"
  },
  {
    "id": "nld-sofianssiregar",
    "language": "Dutch",
    "author": "Sofian S. Siregar",
    "direction": "ltr",
    "label": "Dutch — Sofian S. Siregar"
  },
  {
    "id": "nld-unknown",
    "language": "Dutch",
    "author": "Van De Taal",
    "direction": "ltr",
    "label": "Dutch — Van De Taal"
  },
  {
    "id": "eng-ajarberry",
    "language": "English",
    "author": "A. J. Arberry",
    "direction": "ltr",
    "label": "English — A. J. Arberry"
  },
  {
    "id": "eng-abdelhaleem",
    "language": "English",
    "author": "Abdel Haleem",
    "direction": "ltr",
    "label": "English — Abdel Haleem"
  },
  {
    "id": "eng-abdulhye",
    "language": "English",
    "author": "Abdul Hye",
    "direction": "ltr",
    "label": "English — Abdul Hye"
  },
  {
    "id": "eng-abdulmajiddarya",
    "language": "English",
    "author": "Abdul Majid Daryabadi",
    "direction": "ltr",
    "label": "English — Abdul Majid Daryabadi"
  },
  {
    "id": "eng-abdullahyusufal",
    "language": "English",
    "author": "Abdullah Yusuf Ali",
    "direction": "ltr",
    "label": "English — Abdullah Yusuf Ali"
  },
  {
    "id": "eng-abulalamaududi",
    "language": "English",
    "author": "Abul Ala Maududi",
    "direction": "ltr",
    "label": "English — Abul Ala Maududi"
  },
  {
    "id": "eng-ahmedali",
    "language": "English",
    "author": "Ahmed Ali",
    "direction": "ltr",
    "label": "English — Ahmed Ali"
  },
  {
    "id": "eng-aishabewley",
    "language": "English",
    "author": "Aisha Bewley",
    "direction": "ltr",
    "label": "English — Aisha Bewley"
  },
  {
    "id": "eng-albilalmuhammad",
    "language": "English",
    "author": "Al Bilal Muhammad Et Al",
    "direction": "ltr",
    "label": "English — Al Bilal Muhammad Et Al"
  },
  {
    "id": "eng-alibakhtiarinej",
    "language": "English",
    "author": "Ali Bakhtiari Nejad",
    "direction": "ltr",
    "label": "English — Ali Bakhtiari Nejad"
  },
  {
    "id": "eng-aliquliqarai",
    "language": "English",
    "author": "Ali Quli Qarai (1)",
    "direction": "ltr",
    "label": "English — Ali Quli Qarai (1)"
  },
  {
    "id": "eng-aliquliqarai1",
    "language": "English",
    "author": "Ali Quli Qarai (2)",
    "direction": "ltr",
    "label": "English — Ali Quli Qarai (2)"
  },
  {
    "id": "eng-aliunal",
    "language": "English",
    "author": "Ali Unal",
    "direction": "ltr",
    "label": "English — Ali Unal"
  },
  {
    "id": "eng-almuntakhabfita",
    "language": "English",
    "author": "Almuntakhab Fi Tafsir Alquran Alkarim",
    "direction": "ltr",
    "label": "English — Almuntakhab Fi Tafsir Alquran Alkarim"
  },
  {
    "id": "eng-drkamalomar",
    "language": "English",
    "author": "Dr Kamal Omar",
    "direction": "ltr",
    "label": "English — Dr Kamal Omar"
  },
  {
    "id": "eng-drlalehbakhtiar",
    "language": "English",
    "author": "Dr Laleh Bakhtiar",
    "direction": "ltr",
    "label": "English — Dr Laleh Bakhtiar"
  },
  {
    "id": "eng-drmunirmunshey",
    "language": "English",
    "author": "Dr Munir Munshey",
    "direction": "ltr",
    "label": "English — Dr Munir Munshey"
  },
  {
    "id": "eng-edwardhenrypalm",
    "language": "English",
    "author": "Edward Henry Palmer",
    "direction": "ltr",
    "label": "English — Edward Henry Palmer"
  },
  {
    "id": "eng-farookmalik",
    "language": "English",
    "author": "Farook Malik",
    "direction": "ltr",
    "label": "English — Farook Malik"
  },
  {
    "id": "eng-georgesale",
    "language": "English",
    "author": "George Sale",
    "direction": "ltr",
    "label": "English — George Sale"
  },
  {
    "id": "eng-hamidsaziz",
    "language": "English",
    "author": "Hamid S Aziz",
    "direction": "ltr",
    "label": "English — Hamid S Aziz"
  },
  {
    "id": "eng-johnmedowsrodwe",
    "language": "English",
    "author": "John Medows Rodwell",
    "direction": "ltr",
    "label": "English — John Medows Rodwell"
  },
  {
    "id": "eng-literal",
    "language": "English",
    "author": "Literal",
    "direction": "ltr",
    "label": "English — Literal"
  },
  {
    "id": "eng-maududi",
    "language": "English",
    "author": "Maududi",
    "direction": "ltr",
    "label": "English — Maududi"
  },
  {
    "id": "eng-miraneesorigina",
    "language": "English",
    "author": "Mir Anees Original",
    "direction": "ltr",
    "label": "English — Mir Anees Original"
  },
  {
    "id": "eng-miraneesuddin",
    "language": "English",
    "author": "Mir Aneesuddin",
    "direction": "ltr",
    "label": "English — Mir Aneesuddin"
  },
  {
    "id": "eng-mohammadhabibsh",
    "language": "English",
    "author": "Mohammad Habib Shakir",
    "direction": "ltr",
    "label": "English — Mohammad Habib Shakir"
  },
  {
    "id": "eng-mohammadshafi",
    "language": "English",
    "author": "Mohammad Shafi",
    "direction": "ltr",
    "label": "English — Mohammad Shafi"
  },
  {
    "id": "eng-mohammedmarmadu",
    "language": "English",
    "author": "Mohammed Marmaduke William Pickthall",
    "direction": "ltr",
    "label": "English — Mohammed Marmaduke William Pickthall"
  },
  {
    "id": "eng-muftitaqiusmani",
    "language": "English",
    "author": "Mufti Taqi Usmani",
    "direction": "ltr",
    "label": "English — Mufti Taqi Usmani"
  },
  {
    "id": "eng-muhammadasad",
    "language": "English",
    "author": "Muhammad Asad",
    "direction": "ltr",
    "label": "English — Muhammad Asad"
  },
  {
    "id": "eng-muhammadmahmoud",
    "language": "English",
    "author": "Muhammad Mahmoud Ghali",
    "direction": "ltr",
    "label": "English — Muhammad Mahmoud Ghali"
  },
  {
    "id": "eng-muhammadsarwar",
    "language": "English",
    "author": "Muhammad Sarwar",
    "direction": "ltr",
    "label": "English — Muhammad Sarwar"
  },
  {
    "id": "eng-muhammadtaqiudd",
    "language": "English",
    "author": "Muhammad Taqi Ud Din Al Hilali And Muhammad Muhsin Khan",
    "direction": "ltr",
    "label": "English — Muhammad Taqi Ud Din Al Hilali And Muhammad Muhsin Khan"
  },
  {
    "id": "eng-muhammadtaqiusm",
    "language": "English",
    "author": "Muhammad Taqi Usmani",
    "direction": "ltr",
    "label": "English — Muhammad Taqi Usmani"
  },
  {
    "id": "eng-mustafakhattaba",
    "language": "English",
    "author": "Mustafa Khattab Allah Edition",
    "direction": "ltr",
    "label": "English — Mustafa Khattab Allah Edition"
  },
  {
    "id": "eng-mustafakhattabg",
    "language": "English",
    "author": "Mustafa Khattab God Edition",
    "direction": "ltr",
    "label": "English — Mustafa Khattab God Edition"
  },
  {
    "id": "eng-njdawood",
    "language": "English",
    "author": "N J Dawood",
    "direction": "ltr",
    "label": "English — N J Dawood"
  },
  {
    "id": "eng-rowwadtranslati",
    "language": "English",
    "author": "Rowwad Translation Center",
    "direction": "ltr",
    "label": "English — Rowwad Translation Center"
  },
  {
    "id": "eng-safikaskas",
    "language": "English",
    "author": "Safi Kaskas",
    "direction": "ltr",
    "label": "English — Safi Kaskas"
  },
  {
    "id": "eng-safiurrahmanalm",
    "language": "English",
    "author": "Safi Ur Rahman Al Mubarakpuri",
    "direction": "ltr",
    "label": "English — Safi Ur Rahman Al Mubarakpuri"
  },
  {
    "id": "eng-shabbirahmed",
    "language": "English",
    "author": "Shabbir Ahmed",
    "direction": "ltr",
    "label": "English — Shabbir Ahmed"
  },
  {
    "id": "eng-syedvickarahame",
    "language": "English",
    "author": "Syed Vickar Ahamed",
    "direction": "ltr",
    "label": "English — Syed Vickar Ahamed"
  },
  {
    "id": "eng-talalaitaninewt",
    "language": "English",
    "author": "Talal A Itani New Translation",
    "direction": "ltr",
    "label": "English — Talal A Itani New Translation"
  },
  {
    "id": "eng-talalitani",
    "language": "English",
    "author": "Talal Itani",
    "direction": "ltr",
    "label": "English — Talal Itani"
  },
  {
    "id": "eng-tbirving",
    "language": "English",
    "author": "Tbirving",
    "direction": "ltr",
    "label": "English — Tbirving"
  },
  {
    "id": "eng-themonotheistgr",
    "language": "English",
    "author": "The Monotheist Group Edition (1)",
    "direction": "ltr",
    "label": "English — The Monotheist Group Edition (1)"
  },
  {
    "id": "eng-themonotheistgr1",
    "language": "English",
    "author": "The Monotheist Group Edition (2)",
    "direction": "ltr",
    "label": "English — The Monotheist Group Edition (2)"
  },
  {
    "id": "eng-thestudyquran",
    "language": "English",
    "author": "The Study Quran",
    "direction": "ltr",
    "label": "English — The Study Quran"
  },
  {
    "id": "eng-ummmuhammad",
    "language": "English",
    "author": "Umm Muhammad",
    "direction": "ltr",
    "label": "English — Umm Muhammad"
  },
  {
    "id": "eng-wahiduddinkhan",
    "language": "English",
    "author": "Wahiduddin Khan",
    "direction": "ltr",
    "label": "English — Wahiduddin Khan"
  },
  {
    "id": "eng-yusufaliorig",
    "language": "English",
    "author": "Yusuf Ali Orig",
    "direction": "ltr",
    "label": "English — Yusuf Ali Orig"
  },
  {
    "id": "epo-hadiabdollahian",
    "language": "Esperanto",
    "author": "Hadi Abdollahian",
    "direction": "ltr",
    "label": "Esperanto — Hadi Abdollahian"
  },
  {
    "id": "fil-abdullatifeduar",
    "language": "Filipino",
    "author": "Abdullatif Eduardo M. Arceo",
    "direction": "ltr",
    "label": "Filipino — Abdullatif Eduardo M. Arceo"
  },
  {
    "id": "fil-wwwislamhouseco",
    "language": "Filipino",
    "author": "Www.islamhouse.com",
    "direction": "ltr",
    "label": "Filipino — Www.islamhouse.com"
  },
  {
    "id": "fin-unknown",
    "language": "Finnish",
    "author": "Unknown",
    "direction": "ltr",
    "label": "Finnish — Unknown"
  },
  {
    "id": "fra-islamicfoundati",
    "language": "French",
    "author": "Islamic Foundation",
    "direction": "ltr",
    "label": "French — Islamic Foundation"
  },
  {
    "id": "fra-muhammadhameedu",
    "language": "French",
    "author": "Muhammad Hameedullah",
    "direction": "ltr",
    "label": "French — Muhammad Hameedullah"
  },
  {
    "id": "fra-muhammadhamidul",
    "language": "French",
    "author": "Muhammad Hamidullah",
    "direction": "ltr",
    "label": "French — Muhammad Hamidullah"
  },
  {
    "id": "fra-rashidmaash",
    "language": "French",
    "author": "Rashid Maash",
    "direction": "ltr",
    "label": "French — Rashid Maash"
  },
  {
    "id": "fra-shahnazsaidiben",
    "language": "French",
    "author": "Shahnaz Saidi Benbetka",
    "direction": "ltr",
    "label": "French — Shahnaz Saidi Benbetka"
  },
  {
    "id": "ful-rowadtranslatio",
    "language": "Fulah",
    "author": "Rowad Translation Center And Islamhouse",
    "direction": "ltr",
    "label": "Fulah — Rowad Translation Center And Islamhouse"
  },
  {
    "id": "lug-fareeqmusa",
    "language": "Ganda",
    "author": "Fareeq Musa",
    "direction": "ltr",
    "label": "Ganda — Fareeq Musa"
  },
  {
    "id": "deu-asfbubenheimand",
    "language": "German",
    "author": "A. S. F. Bubenheim And N. Elyas",
    "direction": "ltr",
    "label": "German — A. S. F. Bubenheim And N. Elyas"
  },
  {
    "id": "deu-aburidamuhammad",
    "language": "German",
    "author": "Abu Rida Muhammad Ibn Ahmad Ibn Rassoul",
    "direction": "ltr",
    "label": "German — Abu Rida Muhammad Ibn Ahmad Ibn Rassoul"
  },
  {
    "id": "deu-adeltheodorkhou",
    "language": "German",
    "author": "Adel Theodor Khoury",
    "direction": "ltr",
    "label": "German — Adel Theodor Khoury"
  },
  {
    "id": "deu-amirzaidan",
    "language": "German",
    "author": "Amir Zaidan",
    "direction": "ltr",
    "label": "German — Amir Zaidan"
  },
  {
    "id": "deu-frankbubenheima",
    "language": "German",
    "author": "Frank Bubenheim And Nadeem Elyas",
    "direction": "ltr",
    "label": "German — Frank Bubenheim And Nadeem Elyas"
  },
  {
    "id": "guj-rabilaalomari",
    "language": "Gujarati",
    "author": "Rabila Al Omari",
    "direction": "ltr",
    "label": "Gujarati — Rabila Al Omari"
  },
  {
    "id": "hau-abubakarmahmood",
    "language": "Hausa",
    "author": "Abubakar Mahmood Jummi",
    "direction": "ltr",
    "label": "Hausa — Abubakar Mahmood Jummi"
  },
  {
    "id": "hau-abubakarmahmoud",
    "language": "Hausa",
    "author": "Abubakar Mahmoud Gumi",
    "direction": "ltr",
    "label": "Hausa — Abubakar Mahmoud Gumi"
  },
  {
    "id": "heb-darusalamhousei",
    "language": "Hebrew",
    "author": "Darusalam House In Jerusalem",
    "direction": "rtl",
    "label": "Hebrew — Darusalam House In Jerusalem"
  },
  {
    "id": "heb-unknown",
    "language": "Hebrew",
    "author": "Unknown",
    "direction": "rtl",
    "label": "Hebrew — Unknown"
  },
  {
    "id": "hin-maulanaazizulha",
    "language": "Hindi",
    "author": "Maulana Azizul Haque Al Umari",
    "direction": "ltr",
    "label": "Hindi — Maulana Azizul Haque Al Umari"
  },
  {
    "id": "hin-muhammadfarooqk",
    "language": "Hindi",
    "author": "Muhammad Farooq Khan And Muhammad Ahmed",
    "direction": "ltr",
    "label": "Hindi — Muhammad Farooq Khan And Muhammad Ahmed"
  },
  {
    "id": "hin-suhelfarooqkhan",
    "language": "Hindi",
    "author": "Suhel Farooq Khan And Saifur Rahman Nadwi",
    "direction": "ltr",
    "label": "Hindi — Suhel Farooq Khan And Saifur Rahman Nadwi"
  },
  {
    "id": "hun-drahmedabdelrah",
    "language": "Hungarian",
    "author": "Dr. Ahmed Abdel Rahman Okfat Tashaab",
    "direction": "ltr",
    "label": "Hungarian — Dr. Ahmed Abdel Rahman Okfat Tashaab"
  },
  {
    "id": "ind-indonesianislam",
    "language": "Indonesian",
    "author": "Indonesian Islamic Affairs Ministry",
    "direction": "ltr",
    "label": "Indonesian — Indonesian Islamic Affairs Ministry"
  },
  {
    "id": "ind-jalaladdinalmah",
    "language": "Indonesian",
    "author": "Jalal Ad Din Al Mahalli And Jalal Ad Din As Suyuti",
    "direction": "ltr",
    "label": "Indonesian — Jalal Ad Din Al Mahalli And Jalal Ad Din As Suyuti"
  },
  {
    "id": "ind-kingfahdcomplex",
    "language": "Indonesian",
    "author": "King Fahd Complex",
    "direction": "ltr",
    "label": "Indonesian — King Fahd Complex"
  },
  {
    "id": "ind-muhammadquraish",
    "language": "Indonesian",
    "author": "Muhammad Quraish Shihab Et Al.",
    "direction": "ltr",
    "label": "Indonesian — Muhammad Quraish Shihab Et Al."
  },
  {
    "id": "ind-thesabiqcompany",
    "language": "Indonesian",
    "author": "The Sabiq Company",
    "direction": "ltr",
    "label": "Indonesian — The Sabiq Company"
  },
  {
    "id": "ind-unknown",
    "language": "Indonesian",
    "author": "Unknown",
    "direction": "ltr",
    "label": "Indonesian — Unknown"
  },
  {
    "id": "ilp-abdulazizgroaal",
    "language": "Iranun",
    "author": "Abdul Aziz Gro Aalem Saromintang",
    "direction": "ltr",
    "label": "Iranun — Abdul Aziz Gro Aalem Saromintang"
  },
  {
    "id": "ita-hamzarobertopic",
    "language": "Italian",
    "author": "Hamza Roberto Piccardo",
    "direction": "ltr",
    "label": "Italian — Hamza Roberto Piccardo"
  },
  {
    "id": "jpn-ryoichimita",
    "language": "Japanese",
    "author": "Ryoichi Mita",
    "direction": "ltr",
    "label": "Japanese — Ryoichi Mita"
  },
  {
    "id": "jav-unknown",
    "language": "Javanese",
    "author": "Unknown",
    "direction": "ltr",
    "label": "Javanese — Unknown"
  },
  {
    "id": "kan-abdussalamputhi",
    "language": "Kannada",
    "author": "Abdussalam Puthige",
    "direction": "ltr",
    "label": "Kannada — Abdussalam Puthige"
  },
  {
    "id": "kaz-khalifahaltai",
    "language": "Kazakh",
    "author": "Khalifah Altai",
    "direction": "ltr",
    "label": "Kazakh — Khalifah Altai"
  },
  {
    "id": "kaz-khalifahaltaich",
    "language": "Kazakh",
    "author": "Khalifah Altai Charity Foundation",
    "direction": "ltr",
    "label": "Kazakh — Khalifah Altai Charity Foundation"
  },
  {
    "id": "knx-unknown",
    "language": "Kendayan",
    "author": "Unknown",
    "direction": "ltr",
    "label": "Kendayan — Unknown"
  },
  {
    "id": "khm-cambodianmuslim",
    "language": "Khmer",
    "author": "Cambodian Muslim Community Development",
    "direction": "ltr",
    "label": "Khmer — Cambodian Muslim Community Development"
  },
  {
    "id": "kin-rmcrwanda",
    "language": "Kinyarwanda",
    "author": "R. M. C. Rwanda",
    "direction": "ltr",
    "label": "Kinyarwanda — R. M. C. Rwanda"
  },
  {
    "id": "kin-rwandamuslimsas",
    "language": "Kinyarwanda",
    "author": "Rwanda Muslims Association Team",
    "direction": "ltr",
    "label": "Kinyarwanda — Rwanda Muslims Association Team"
  },
  {
    "id": "kir-shamsaldinhakim",
    "language": "Kirghiz",
    "author": "Shams Al Din Hakimov",
    "direction": "ltr",
    "label": "Kirghiz — Shams Al Din Hakimov"
  },
  {
    "id": "kor-hamidchoi",
    "language": "Korean",
    "author": "Hamid Choi",
    "direction": "ltr",
    "label": "Korean — Hamid Choi"
  },
  {
    "id": "kor-unknown",
    "language": "Korean",
    "author": "Unknown",
    "direction": "ltr",
    "label": "Korean — Unknown"
  },
  {
    "id": "kur-burhanmuhammada",
    "language": "Kurdish",
    "author": "Burhan Muhammad Amin",
    "direction": "rtl",
    "label": "Kurdish — Burhan Muhammad Amin"
  },
  {
    "id": "kur-muhammadsalehba",
    "language": "Kurdish",
    "author": "Muhammad Saleh Bamoki",
    "direction": "rtl",
    "label": "Kurdish — Muhammad Saleh Bamoki"
  },
  {
    "id": "kmr-unknown",
    "language": "Kurmanji",
    "author": "Unknown",
    "direction": "ltr",
    "label": "Kurmanji — Unknown"
  },
  {
    "id": "lat-hadiabdollahian",
    "language": "Latin",
    "author": "Hadi Abdollahian",
    "direction": "ltr",
    "label": "Latin — Hadi Abdollahian"
  },
  {
    "id": "lin-zakariyamuhamme",
    "language": "Lingala",
    "author": "Zakariya Muhammed Balingongo",
    "direction": "ltr",
    "label": "Lingala — Zakariya Muhammed Balingongo"
  },
  {
    "id": "luy-mohammadramadha",
    "language": "Luyia",
    "author": "Mohammad Ramadhan Sebwa, Ramadhan Hajj Ndeka, Ismail Were, Musa Murasi Salim Kukuya, Yusuf Shiundu Malala, Yahya Wafula Ojwang, Haroon Albert Msah",
    "direction": "ltr",
    "label": "Luyia — Mohammad Ramadhan Sebwa, Ramadhan Hajj Ndeka, Ismail Were, Musa Murasi Salim Kukuya, Yusuf Shiundu Malala, Yahya Wafula Ojwang, Haroon Albert Msah"
  },
  {
    "id": "mkd-macedonianschol",
    "language": "Macedonian",
    "author": "Macedonian Scholars",
    "direction": "ltr",
    "label": "Macedonian — Macedonian Scholars"
  },
  {
    "id": "mkd-sheikhhassangil",
    "language": "Macedonian",
    "author": "Sheikh Hassan Gilo",
    "direction": "ltr",
    "label": "Macedonian — Sheikh Hassan Gilo"
  },
  {
    "id": "msa-abdullahmuhamma",
    "language": "Malay",
    "author": "Abdullah Muhammad Basmeih",
    "direction": "ltr",
    "label": "Malay — Abdullah Muhammad Basmeih"
  },
  {
    "id": "mal-abdulhameedmada",
    "language": "Malayalam",
    "author": "Abdul Hameed Madani And Kunhi Mohammed",
    "direction": "ltr",
    "label": "Malayalam — Abdul Hameed Madani And Kunhi Mohammed"
  },
  {
    "id": "mal-cheriyamundamab",
    "language": "Malayalam",
    "author": "Cheriyamundam Abdul Hameed And Kunhi Mohammed Parappoor",
    "direction": "ltr",
    "label": "Malayalam — Cheriyamundam Abdul Hameed And Kunhi Mohammed Parappoor"
  },
  {
    "id": "mal-muhammadkarakun",
    "language": "Malayalam",
    "author": "Muhammad Karakunnu And Vanidas Elayavoor",
    "direction": "ltr",
    "label": "Malayalam — Muhammad Karakunnu And Vanidas Elayavoor"
  },
  {
    "id": "mlt-martinrzammitmu",
    "language": "Maltese",
    "author": "Martin R. Zammit, Muhammad El Sadi",
    "direction": "ltr",
    "label": "Maltese — Martin R. Zammit, Muhammad El Sadi"
  },
  {
    "id": "mrw-guroalimsaroman",
    "language": "Maranao",
    "author": "Guro Alim Saromantang",
    "direction": "ltr",
    "label": "Maranao — Guro Alim Saromantang"
  },
  {
    "id": "mar-muhammadshafiia",
    "language": "Marathi",
    "author": "Muhammad Shafi I Ansari",
    "direction": "ltr",
    "label": "Marathi — Muhammad Shafi I Ansari"
  },
  {
    "id": "nep-ahlalhadithcent",
    "language": "Nepali",
    "author": "Ahl Al Hadith Central Society Of Nepal",
    "direction": "ltr",
    "label": "Nepali — Ahl Al Hadith Central Society Of Nepal"
  },
  {
    "id": "nor-einarberg",
    "language": "Norwegian",
    "author": "Einar Berg",
    "direction": "ltr",
    "label": "Norwegian — Einar Berg"
  },
  {
    "id": "orm-ghaliapapurapag",
    "language": "Oromo",
    "author": "Ghali Apapur Apaghuna",
    "direction": "ltr",
    "label": "Oromo — Ghali Apapur Apaghuna"
  },
  {
    "id": "pan-drmuhamadhabibb",
    "language": "Panjabi",
    "author": "Dr. Muhamad Habib, Bhai Harpreet Singh, Maulana Wahiduddin Khan",
    "direction": "ltr",
    "label": "Panjabi — Dr. Muhamad Habib, Bhai Harpreet Singh, Maulana Wahiduddin Khan"
  },
  {
    "id": "fas-abdolmohammaday",
    "language": "Persian",
    "author": "Abdolmohammad Ayati",
    "direction": "rtl",
    "label": "Persian — Abdolmohammad Ayati"
  },
  {
    "id": "fas-abolfazlbahramp",
    "language": "Persian",
    "author": "Abolfazl Bahrampour",
    "direction": "rtl",
    "label": "Persian — Abolfazl Bahrampour"
  },
  {
    "id": "fas-bahaoddinkhorra",
    "language": "Persian",
    "author": "Baha Oddin Khorramshahi",
    "direction": "rtl",
    "label": "Persian — Baha Oddin Khorramshahi"
  },
  {
    "id": "fas-drhussientagi",
    "language": "Persian",
    "author": "Dr. Hussien Tagi",
    "direction": "rtl",
    "label": "Persian — Dr. Hussien Tagi"
  },
  {
    "id": "fas-hussainansarian",
    "language": "Persian",
    "author": "Hussain Ansarian",
    "direction": "rtl",
    "label": "Persian — Hussain Ansarian"
  },
  {
    "id": "fas-islamhousecompe",
    "language": "Persian",
    "author": "Islamhouse.com Persian Team",
    "direction": "rtl",
    "label": "Persian — Islamhouse.com Persian Team"
  },
  {
    "id": "fas-mahdielahighoms",
    "language": "Persian",
    "author": "Mahdi Elahi Ghomshei",
    "direction": "rtl",
    "label": "Persian — Mahdi Elahi Ghomshei"
  },
  {
    "id": "fas-mohammadkazemmo",
    "language": "Persian",
    "author": "Mohammad Kazem Moezzi",
    "direction": "rtl",
    "label": "Persian — Mohammad Kazem Moezzi"
  },
  {
    "id": "fas-mohammadmahdifo",
    "language": "Persian",
    "author": "Mohammad Mahdi Fooladvand",
    "direction": "rtl",
    "label": "Persian — Mohammad Mahdi Fooladvand"
  },
  {
    "id": "fas-mohammadsadeqit",
    "language": "Persian",
    "author": "Mohammad Sadeqi Tehrani",
    "direction": "rtl",
    "label": "Persian — Mohammad Sadeqi Tehrani"
  },
  {
    "id": "fas-mohsengharaati",
    "language": "Persian",
    "author": "Mohsen Gharaati",
    "direction": "rtl",
    "label": "Persian — Mohsen Gharaati"
  },
  {
    "id": "fas-mostafakhorramd",
    "language": "Persian",
    "author": "Mostafa Khorramdel",
    "direction": "rtl",
    "label": "Persian — Mostafa Khorramdel"
  },
  {
    "id": "fas-nasermakaremshi",
    "language": "Persian",
    "author": "Naser Makarem Shirazi",
    "direction": "rtl",
    "label": "Persian — Naser Makarem Shirazi"
  },
  {
    "id": "fas-sayyedjalaloddi",
    "language": "Persian",
    "author": "Sayyed Jalaloddin Mojtabavi",
    "direction": "rtl",
    "label": "Persian — Sayyed Jalaloddin Mojtabavi"
  },
  {
    "id": "fas-unknown",
    "language": "Persian",
    "author": "Unknown",
    "direction": "rtl",
    "label": "Persian — Unknown"
  },
  {
    "id": "pol-jozefabielawski",
    "language": "Polish",
    "author": "Jozefa Bielawskiego",
    "direction": "ltr",
    "label": "Polish — Jozefa Bielawskiego"
  },
  {
    "id": "por-helminasr",
    "language": "Portuguese",
    "author": "Helmi Nasr",
    "direction": "ltr",
    "label": "Portuguese — Helmi Nasr"
  },
  {
    "id": "por-samirelhayek",
    "language": "Portuguese",
    "author": "Samir El Hayek",
    "direction": "ltr",
    "label": "Portuguese — Samir El Hayek"
  },
  {
    "id": "pus-abdulwalikhan",
    "language": "Pushto",
    "author": "Abdulwali Khan",
    "direction": "rtl",
    "label": "Pushto — Abdulwali Khan"
  },
  {
    "id": "pus-zakariaabulsala",
    "language": "Pushto",
    "author": "Zakaria Abulsalam",
    "direction": "rtl",
    "label": "Pushto — Zakaria Abulsalam"
  },
  {
    "id": "ron-georgegrigore",
    "language": "Romanian",
    "author": "George Grigore",
    "direction": "ltr",
    "label": "Romanian — George Grigore"
  },
  {
    "id": "ron-hadiabdollahian",
    "language": "Romanian",
    "author": "Hadi Abdollahian",
    "direction": "ltr",
    "label": "Romanian — Hadi Abdollahian"
  },
  {
    "id": "ron-unknown",
    "language": "Romanian",
    "author": "Unknown",
    "direction": "ltr",
    "label": "Romanian — Unknown"
  },
  {
    "id": "run-sheikhamissirad",
    "language": "Rundi",
    "author": "Sheikh Amissi Radjabu Ntamba",
    "direction": "ltr",
    "label": "Rundi — Sheikh Amissi Radjabu Ntamba"
  },
  {
    "id": "rus-abuadel",
    "language": "Russian",
    "author": "Abu Adel",
    "direction": "ltr",
    "label": "Russian — Abu Adel"
  },
  {
    "id": "rus-elmirkuliev",
    "language": "Russian",
    "author": "Elmir Kuliev",
    "direction": "ltr",
    "label": "Russian — Elmir Kuliev"
  },
  {
    "id": "rus-gordysemyonovic",
    "language": "Russian",
    "author": "Gordy Semyonovich Sablukov",
    "direction": "ltr",
    "label": "Russian — Gordy Semyonovich Sablukov"
  },
  {
    "id": "rus-ignatyyulianovi",
    "language": "Russian",
    "author": "Ignaty Yulianovich Krachkovsky",
    "direction": "ltr",
    "label": "Russian — Ignaty Yulianovich Krachkovsky"
  },
  {
    "id": "rus-magomednuriosma",
    "language": "Russian",
    "author": "Magomed Nuri Osmanovich Osmanov",
    "direction": "ltr",
    "label": "Russian — Magomed Nuri Osmanovich Osmanov"
  },
  {
    "id": "rus-ministryofawqaf",
    "language": "Russian",
    "author": "Ministry Of Awqaf, Egypt",
    "direction": "ltr",
    "label": "Russian — Ministry Of Awqaf, Egypt"
  },
  {
    "id": "rus-vporokhova",
    "language": "Russian",
    "author": "V. Porokhova",
    "direction": "ltr",
    "label": "Russian — V. Porokhova"
  },
  {
    "id": "srp-rowwadtranslati",
    "language": "Serbian",
    "author": "Rowwad Translation Center Islamhouse",
    "direction": "ltr",
    "label": "Serbian — Rowwad Translation Center Islamhouse"
  },
  {
    "id": "sna-abdullahjmadini",
    "language": "Shona",
    "author": "Abdullah J. M. Adini And Students",
    "direction": "ltr",
    "label": "Shona — Abdullah J. M. Adini And Students"
  },
  {
    "id": "snd-tajmehmoodamrot",
    "language": "Sindhi",
    "author": "Taj Mehmood Amroti",
    "direction": "rtl",
    "label": "Sindhi — Taj Mehmood Amroti"
  },
  {
    "id": "sin-naseemismailand",
    "language": "Sinhala",
    "author": "Naseem Ismail And Masoor Maulana, Kaleel",
    "direction": "ltr",
    "label": "Sinhala — Naseem Ismail And Masoor Maulana, Kaleel"
  },
  {
    "id": "sin-wwwislamhouseco",
    "language": "Sinhala",
    "author": "Www.islamhouse.com",
    "direction": "ltr",
    "label": "Sinhala — Www.islamhouse.com"
  },
  {
    "id": "slk-hadiabdollahian",
    "language": "Slovak",
    "author": "Hadi Abdollahian",
    "direction": "ltr",
    "label": "Slovak — Hadi Abdollahian"
  },
  {
    "id": "som-abdullahhasanja",
    "language": "Somali",
    "author": "Abdullah Hasan Jacob",
    "direction": "ltr",
    "label": "Somali — Abdullah Hasan Jacob"
  },
  {
    "id": "som-mahmudmuhammada",
    "language": "Somali",
    "author": "Mahmud Muhammad Abduh",
    "direction": "ltr",
    "label": "Somali — Mahmud Muhammad Abduh"
  },
  {
    "id": "som-shaykhmahmoodmu",
    "language": "Somali",
    "author": "Shaykh Mahmood Muhammad Abdu",
    "direction": "ltr",
    "label": "Somali — Shaykh Mahmood Muhammad Abdu"
  },
  {
    "id": "sot-sheikheliaskeke",
    "language": "Sotho",
    "author": "Sheikh Elias Keketso Lelia",
    "direction": "ltr",
    "label": "Sotho — Sheikh Elias Keketso Lelia"
  },
  {
    "id": "spa-abdulqadermouhe",
    "language": "Spanish",
    "author": "Abdul Qader Mouheddine, Sirhan Ali Sanchez.",
    "direction": "ltr",
    "label": "Spanish — Abdul Qader Mouheddine, Sirhan Ali Sanchez."
  },
  {
    "id": "spa-islamicfoundati",
    "language": "Spanish",
    "author": "Islamic Foundation (1)",
    "direction": "ltr",
    "label": "Spanish — Islamic Foundation (1)"
  },
  {
    "id": "spa-islamicfoundati1",
    "language": "Spanish",
    "author": "Islamic Foundation (2)",
    "direction": "ltr",
    "label": "Spanish — Islamic Foundation (2)"
  },
  {
    "id": "spa-juliocortes",
    "language": "Spanish",
    "author": "Julio Cortes",
    "direction": "ltr",
    "label": "Spanish — Julio Cortes"
  },
  {
    "id": "spa-muhammadasadabd",
    "language": "Spanish",
    "author": "Muhammad Asad Abdurrasak Perez",
    "direction": "ltr",
    "label": "Spanish — Muhammad Asad Abdurrasak Perez"
  },
  {
    "id": "spa-muhammadisagarc",
    "language": "Spanish",
    "author": "Muhammad Isa Garcia",
    "direction": "ltr",
    "label": "Spanish — Muhammad Isa Garcia"
  },
  {
    "id": "spa-raulgonzalezbor",
    "language": "Spanish",
    "author": "Raul Gonzalez Bornez",
    "direction": "ltr",
    "label": "Spanish — Raul Gonzalez Bornez"
  },
  {
    "id": "swa-abdullahmuhamma",
    "language": "Swahili",
    "author": "Abdullah Muhammad Abu Bakr",
    "direction": "ltr",
    "label": "Swahili — Abdullah Muhammad Abu Bakr"
  },
  {
    "id": "swa-alimuhsinalbarw",
    "language": "Swahili",
    "author": "Ali Muhsin Al Barwani",
    "direction": "ltr",
    "label": "Swahili — Ali Muhsin Al Barwani"
  },
  {
    "id": "swe-knutbernstrom",
    "language": "Swedish",
    "author": "Knut Bernstrom",
    "direction": "ltr",
    "label": "Swedish — Knut Bernstrom"
  },
  {
    "id": "tgk-abdolmohammaday",
    "language": "Tajik",
    "author": "Abdolmohammad Ayati",
    "direction": "ltr",
    "label": "Tajik — Abdolmohammad Ayati"
  },
  {
    "id": "tgk-khojamirov",
    "language": "Tajik",
    "author": "Khoja Mirov",
    "direction": "ltr",
    "label": "Tajik — Khoja Mirov"
  },
  {
    "id": "tgk-wwwislamhouseco",
    "language": "Tajik",
    "author": "Www.islamhouse.com",
    "direction": "ltr",
    "label": "Tajik — Www.islamhouse.com"
  },
  {
    "id": "tam-abdulhameedbaqa",
    "language": "Tamil",
    "author": "Abdulhameed Baqavi",
    "direction": "ltr",
    "label": "Tamil — Abdulhameed Baqavi"
  },
  {
    "id": "tam-janturstfoundat",
    "language": "Tamil",
    "author": "Jan Turst Foundation",
    "direction": "ltr",
    "label": "Tamil — Jan Turst Foundation"
  },
  {
    "id": "tat-yakubibnnugman",
    "language": "Tatar",
    "author": "Yakub Ibn Nugman",
    "direction": "ltr",
    "label": "Tatar — Yakub Ibn Nugman"
  },
  {
    "id": "tel-abdulraheemmoha",
    "language": "Telugu",
    "author": "Abdul Raheem Mohammad Moulana",
    "direction": "ltr",
    "label": "Telugu — Abdul Raheem Mohammad Moulana"
  },
  {
    "id": "tel-muhammadazizurr",
    "language": "Telugu",
    "author": "Muhammad Aziz Ur Rehman",
    "direction": "ltr",
    "label": "Telugu — Muhammad Aziz Ur Rehman"
  },
  {
    "id": "tha-groupfromthesoc",
    "language": "Thai",
    "author": "Group From The Society Of Graduates Of Thai Universities And Institutes",
    "direction": "ltr",
    "label": "Thai — Group From The Society Of Graduates Of Thai Universities And Institutes"
  },
  {
    "id": "tha-kingfahadquranc",
    "language": "Thai",
    "author": "King Fahad Quran Complex",
    "direction": "ltr",
    "label": "Thai — King Fahad Quran Complex"
  },
  {
    "id": "tur-abdulbakigolpin",
    "language": "Turkish",
    "author": "Abdulbaki Golpinarli",
    "direction": "ltr",
    "label": "Turkish — Abdulbaki Golpinarli"
  },
  {
    "id": "tur-ademugur",
    "language": "Turkish",
    "author": "Adem Ugur",
    "direction": "ltr",
    "label": "Turkish — Adem Ugur"
  },
  {
    "id": "tur-alibulac",
    "language": "Turkish",
    "author": "Ali Bulac",
    "direction": "ltr",
    "label": "Turkish — Ali Bulac"
  },
  {
    "id": "tur-alifikriyavuz",
    "language": "Turkish",
    "author": "Ali Fikri Yavuz",
    "direction": "ltr",
    "label": "Turkish — Ali Fikri Yavuz"
  },
  {
    "id": "tur-celalyldrm",
    "language": "Turkish",
    "author": "Celal Y Ld R M",
    "direction": "ltr",
    "label": "Turkish — Celal Y Ld R M"
  },
  {
    "id": "tur-diyanetisleri",
    "language": "Turkish",
    "author": "Diyanet Isleri (1)",
    "direction": "ltr",
    "label": "Turkish — Diyanet Isleri (1)"
  },
  {
    "id": "tur-diyanetisleri1",
    "language": "Turkish",
    "author": "Diyanet Isleri (2)",
    "direction": "ltr",
    "label": "Turkish — Diyanet Isleri (2)"
  },
  {
    "id": "tur-diyanetvakfi",
    "language": "Turkish",
    "author": "Diyanet Vakfi",
    "direction": "ltr",
    "label": "Turkish — Diyanet Vakfi"
  },
  {
    "id": "tur-edipyuksel",
    "language": "Turkish",
    "author": "Edip Yuksel",
    "direction": "ltr",
    "label": "Turkish — Edip Yuksel"
  },
  {
    "id": "tur-elmallsadelesti",
    "language": "Turkish",
    "author": "Elmal L Sadelestirilmis (1)",
    "direction": "ltr",
    "label": "Turkish — Elmal L Sadelestirilmis (1)"
  },
  {
    "id": "tur-elmallsadelesti1",
    "language": "Turkish",
    "author": "Elmal L Sadelestirilmis (2)",
    "direction": "ltr",
    "label": "Turkish — Elmal L Sadelestirilmis (2)"
  },
  {
    "id": "tur-elmalilihamdiya",
    "language": "Turkish",
    "author": "Elmalili Hamdi Yazir",
    "direction": "ltr",
    "label": "Turkish — Elmalili Hamdi Yazir"
  },
  {
    "id": "tur-fizilalilkuran",
    "language": "Turkish",
    "author": "Fizilal Il Kuran",
    "direction": "ltr",
    "label": "Turkish — Fizilal Il Kuran"
  },
  {
    "id": "tur-gultekinonan",
    "language": "Turkish",
    "author": "Gultekin Onan",
    "direction": "ltr",
    "label": "Turkish — Gultekin Onan"
  },
  {
    "id": "tur-hasanbasricanta",
    "language": "Turkish",
    "author": "Hasan Basri Cantay",
    "direction": "ltr",
    "label": "Turkish — Hasan Basri Cantay"
  },
  {
    "id": "tur-ibnikesir",
    "language": "Turkish",
    "author": "Ibni Kesir",
    "direction": "ltr",
    "label": "Turkish — Ibni Kesir"
  },
  {
    "id": "tur-iskenderalimihr",
    "language": "Turkish",
    "author": "Iskender Ali Mihr",
    "direction": "ltr",
    "label": "Turkish — Iskender Ali Mihr"
  },
  {
    "id": "tur-latinalphabet",
    "language": "Turkish",
    "author": "Latin Alphabet (1)",
    "direction": "ltr",
    "label": "Turkish — Latin Alphabet (1)"
  },
  {
    "id": "tur-latinalphabet1",
    "language": "Turkish",
    "author": "Latin Alphabet (2)",
    "direction": "ltr",
    "label": "Turkish — Latin Alphabet (2)"
  },
  {
    "id": "tur-muhammedesed",
    "language": "Turkish",
    "author": "Muhammed Esed",
    "direction": "ltr",
    "label": "Turkish — Muhammed Esed"
  },
  {
    "id": "tur-muhammetabay",
    "language": "Turkish",
    "author": "Muhammet Abay",
    "direction": "ltr",
    "label": "Turkish — Muhammet Abay"
  },
  {
    "id": "tur-muslimshahin",
    "language": "Turkish",
    "author": "Muslim Shahin",
    "direction": "ltr",
    "label": "Turkish — Muslim Shahin"
  },
  {
    "id": "tur-sabanpiris",
    "language": "Turkish",
    "author": "Saban Piris",
    "direction": "ltr",
    "label": "Turkish — Saban Piris"
  },
  {
    "id": "tur-shabanbritch",
    "language": "Turkish",
    "author": "Shaban Britch",
    "direction": "ltr",
    "label": "Turkish — Shaban Britch"
  },
  {
    "id": "tur-suatyildirim",
    "language": "Turkish",
    "author": "Suat Yildirim",
    "direction": "ltr",
    "label": "Turkish — Suat Yildirim"
  },
  {
    "id": "tur-suleymanates",
    "language": "Turkish",
    "author": "Suleyman Ates",
    "direction": "ltr",
    "label": "Turkish — Suleyman Ates"
  },
  {
    "id": "tur-tefhimulkuran",
    "language": "Turkish",
    "author": "Tefhim Ul Kuran",
    "direction": "ltr",
    "label": "Turkish — Tefhim Ul Kuran"
  },
  {
    "id": "tur-wwwislamhouseco",
    "language": "Turkish",
    "author": "Www.islamhouse.com",
    "direction": "ltr",
    "label": "Turkish — Www.islamhouse.com"
  },
  {
    "id": "tur-ynozturk",
    "language": "Turkish",
    "author": "Y. N. Ozturk",
    "direction": "ltr",
    "label": "Turkish — Y. N. Ozturk"
  },
  {
    "id": "tur-yasarnuriozturk",
    "language": "Turkish",
    "author": "Yasar Nuri Ozturk (1)",
    "direction": "ltr",
    "label": "Turkish — Yasar Nuri Ozturk (1)"
  },
  {
    "id": "tur-yasarnuriozturk1",
    "language": "Turkish",
    "author": "Yasar Nuri Ozturk (2)",
    "direction": "ltr",
    "label": "Turkish — Yasar Nuri Ozturk (2)"
  },
  {
    "id": "twi-sheikhharounism",
    "language": "Twi",
    "author": "Sheikh Haroun Ismaeel",
    "direction": "ltr",
    "label": "Twi — Sheikh Haroun Ismaeel"
  },
  {
    "id": "uig-muhammadsaleh",
    "language": "Uighur",
    "author": "Muhammad Saleh",
    "direction": "rtl",
    "label": "Uighur — Muhammad Saleh"
  },
  {
    "id": "uig-shaykhmuhammads",
    "language": "Uighur",
    "author": "Shaykh Muhammad Saleh",
    "direction": "rtl",
    "label": "Uighur — Shaykh Muhammad Saleh"
  },
  {
    "id": "ukr-drmikhailoyaqub",
    "language": "Ukrainian",
    "author": "Dr. Mikhailo Yaqubovic",
    "direction": "ltr",
    "label": "Ukrainian — Dr. Mikhailo Yaqubovic"
  },
  {
    "id": "ukr-hadiabdollahian",
    "language": "Ukrainian",
    "author": "Hadi Abdollahian",
    "direction": "ltr",
    "label": "Ukrainian — Hadi Abdollahian"
  },
  {
    "id": "ukr-mykhayloyakubov",
    "language": "Ukrainian",
    "author": "Mykhaylo Yakubovych",
    "direction": "ltr",
    "label": "Ukrainian — Mykhaylo Yakubovych"
  },
  {
    "id": "ukr-yakubovych",
    "language": "Ukrainian",
    "author": "Yakubovych",
    "direction": "ltr",
    "label": "Ukrainian — Yakubovych"
  },
  {
    "id": "urd-abulaalamaududi",
    "language": "Urdu",
    "author": "Abul A Ala Maududi",
    "direction": "rtl",
    "label": "Urdu — Abul A Ala Maududi"
  },
  {
    "id": "urd-ahmedali",
    "language": "Urdu",
    "author": "Ahmed Ali",
    "direction": "rtl",
    "label": "Urdu — Ahmed Ali"
  },
  {
    "id": "urd-fatehmuhammadja",
    "language": "Urdu",
    "author": "Fateh Muhammad Jalandhry",
    "direction": "rtl",
    "label": "Urdu — Fateh Muhammad Jalandhry"
  },
  {
    "id": "urd-mahmoodulhassan",
    "language": "Urdu",
    "author": "Mahmood Ul Hassan",
    "direction": "rtl",
    "label": "Urdu — Mahmood Ul Hassan"
  },
  {
    "id": "urd-muhammadhussain",
    "language": "Urdu",
    "author": "Muhammad Hussain Najafi",
    "direction": "rtl",
    "label": "Urdu — Muhammad Hussain Najafi"
  },
  {
    "id": "urd-muhammadjunagar",
    "language": "Urdu",
    "author": "Muhammad Junagarhi",
    "direction": "rtl",
    "label": "Urdu — Muhammad Junagarhi"
  },
  {
    "id": "urd-muhammadjunagar1",
    "language": "Urdu",
    "author": "Muhammad Junagarhi, Muhammad Kazim",
    "direction": "ltr",
    "label": "Urdu — Muhammad Junagarhi, Muhammad Kazim"
  },
  {
    "id": "urd-muhammadkaramsh",
    "language": "Urdu",
    "author": "Muhammad Karam Shah Al Azhari",
    "direction": "rtl",
    "label": "Urdu — Muhammad Karam Shah Al Azhari"
  },
  {
    "id": "urd-muhammadtahirul",
    "language": "Urdu",
    "author": "Muhammad Tahir Ul Qadri",
    "direction": "rtl",
    "label": "Urdu — Muhammad Tahir Ul Qadri"
  },
  {
    "id": "urd-muhammadtaqiusm",
    "language": "Urdu",
    "author": "Muhammad Taqi Usmani",
    "direction": "rtl",
    "label": "Urdu — Muhammad Taqi Usmani"
  },
  {
    "id": "urd-syedzeeshanhaid",
    "language": "Urdu",
    "author": "Syed Zeeshan Haider Jawadi",
    "direction": "rtl",
    "label": "Urdu — Syed Zeeshan Haider Jawadi"
  },
  {
    "id": "uzb-alaaudeenmansou",
    "language": "Uzbek",
    "author": "Alaaudeen Mansour",
    "direction": "ltr",
    "label": "Uzbek — Alaaudeen Mansour"
  },
  {
    "id": "uzb-alauddinmansour",
    "language": "Uzbek",
    "author": "Alauddin Mansour",
    "direction": "ltr",
    "label": "Uzbek — Alauddin Mansour"
  },
  {
    "id": "uzb-muhammadsodikmu",
    "language": "Uzbek",
    "author": "Muhammad Sodik Muhammad Yusuf",
    "direction": "ltr",
    "label": "Uzbek — Muhammad Sodik Muhammad Yusuf"
  },
  {
    "id": "vie-hassanabdulkari",
    "language": "Vietnamese",
    "author": "Hassan Abdulkarim",
    "direction": "ltr",
    "label": "Vietnamese — Hassan Abdulkarim"
  },
  {
    "id": "vie-rowwadtranslati",
    "language": "Vietnamese",
    "author": "Rowwad Translation Center",
    "direction": "ltr",
    "label": "Vietnamese — Rowwad Translation Center"
  },
  {
    "id": "xho-imaamismaaeelng",
    "language": "Xhosa",
    "author": "Imaam Ismaaeel Ngqoyiyana",
    "direction": "ltr",
    "label": "Xhosa — Imaam Ismaaeel Ngqoyiyana"
  },
  {
    "id": "yuw-muhammadbinabdu",
    "language": "Yau",
    "author": "Muhammad Bin Abdul Hamid Silika",
    "direction": "ltr",
    "label": "Yau — Muhammad Bin Abdul Hamid Silika"
  },
  {
    "id": "yor-shaykhaburahima",
    "language": "Yoruba",
    "author": "Shaykh Abu Rahimah Mikael Aykyuni",
    "direction": "ltr",
    "label": "Yoruba — Shaykh Abu Rahimah Mikael Aykyuni"
  },
  {
    "id": "zul-iqembulezifundi",
    "language": "Zulu",
    "author": "Iqembu Lezifundiswa, Mussa Muhammad Telela , Uthman Mfanafuthi Msomi, Moulana Abdur Rahman Chilipa, Haji Ibrahim Mondli Japhet Mthembu, Moulana Imran Ngcobo, Moulana Eshaaq Osman",
    "direction": "ltr",
    "label": "Zulu — Iqembu Lezifundiswa, Mussa Muhammad Telela , Uthman Mfanafuthi Msomi, Moulana Abdur Rahman Chilipa, Haji Ibrahim Mondli Japhet Mthembu, Moulana Imran Ngcobo, Moulana Eshaaq Osman"
  }
];
