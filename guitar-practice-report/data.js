"use strict";

// 全部內容整理自同目錄上層的 report.md（中級吉他學習者練琴應用調研報告）。
// 文字盡量保留報告原句；報告標為「未確認」的資訊照樣保留「未確認」字樣。

const GuitarData = (() => {
  const source = {
    title: "中級吉他學習者練琴應用調研報告",
    checked: "2026-12-06",
    note: "依調研報告整理，可能已過時"
  };

  // 報告第 4 節的七種中級常見瓶頸，順序即報告順序（也是同分時的先後）。
  const bottlenecks = [
    {
      id: "rhythm", section: "4.1", title: "節奏與律動",
      symptoms: ["跟節拍器能彈，跟歌就趕拍或拖拍。", "掃弦節奏型單調，切分與十六分音符不穩。"],
      recommend: "Yousician，搭配節拍器練習法。",
      reasons: [
        "Yousician 會即時標示每個音偏早或偏晚，能把「感覺不穩」量化。",
        "搭配方法：每天固定 10 分鐘，節拍器只打第二、四拍，先慢後快。",
        "替代選擇：Rocksmith+ 讓你在真實歌曲裡練律動。"
      ],
      apps: [
        { app: "yousician", role: "推薦", note: "即時標示每個音偏早或偏晚" },
        { app: "rocksmith", role: "替代", note: "在真實歌曲裡練律動" }
      ]
    },
    {
      id: "chords", section: "4.2", title: "換和弦與換把流暢度",
      symptoms: ["單一和弦按得好，但換和弦時斷拍、悶音。", "封閉和弦換把時常不及。"],
      recommend: "JustinGuitar 的一分鐘換和弦練習，加上 Simply Guitar 或 Yousician 做收音檢查。",
      reasons: [
        "一分鐘換和弦是成熟且可量化的方法：記錄每對和弦一分鐘能換幾次，追蹤進步。",
        "收音型應用可以確認換過去的和弦每根弦都乾淨。",
        "曲目中卡住的換把段落，可用 Rocksmith+ 的段落循環慢練。"
      ],
      apps: [
        { app: "justinguitar", role: "推薦", note: "一分鐘換和弦練習" },
        { app: "simply", role: "搭配", note: "收音檢查和弦是否乾淨" },
        { app: "yousician", role: "搭配", note: "收音檢查和弦是否乾淨" },
        { app: "rocksmith", role: "輔助", note: "卡住的換把段落用段落循環慢練" }
      ]
    },
    {
      id: "fretboard", section: "4.3", title: "指板與音階認知",
      symptoms: ["只會第一把位與一兩個音階指型。", "不知道自己在彈哪個音，無法在不同把位找到同一個音或和弦。"],
      recommend: "JustinGuitar 的音符與音階課程，搭配 Yousician 的指板與音階練習。",
      reasons: ["JustinGuitar 的指板認音與 CAGED 系統講解系統清楚，Yousician 用收音即時驗證你找的音是否正確，兩者互補。"],
      apps: [
        { app: "justinguitar", role: "推薦", note: "音符與音階課程、CAGED 系統講解" },
        { app: "yousician", role: "搭配", note: "收音即時驗證找的音是否正確" }
      ]
    },
    {
      id: "theory", section: "4.4", title: "即興與樂理應用",
      symptoms: ["會背音階，但即興時只會上下跑音階，沒有樂句感。", "不知道和弦與音階的關係。"],
      recommend: "JustinGuitar 的藍調即興課程（免費）與實用樂理課（前幾級免費，後續付費），替代選擇是 Guitar Tricks 的樂理與風格課程。",
      reasons: [
        "這類瓶頸目前沒有應用能自動判斷即興「好不好」，需要靠課程方法與伴奏練習。",
        "JustinGuitar 的免費藍調即興內容足以入手；想系統學樂理，實用樂理課的後續級別需付費。",
        "偏好大量影片與多曲風示範的人，可選 Guitar Tricks。"
      ],
      apps: [
        { app: "justinguitar", role: "推薦", note: "藍調即興課程（免費）與實用樂理課" },
        { app: "guitartricks", role: "替代", note: "樂理與風格課程，影片量大" }
      ]
    },
    {
      id: "ear", section: "4.5", title: "聽音與扒譜",
      symptoms: ["離開譜就不會彈。", "聽不出歌曲的和弦進行或旋律。"],
      recommend: "Ultimate Guitar 付費版的減速與循環功能，加上 JustinGuitar 的扒譜課程方法。",
      reasons: [
        "比較的應用中沒有專門的扒譜評分功能。",
        "有效做法是先自己扒，再用譜核對：用減速與循環反覆聽一小段，自己找音後再對照譜檢查。",
        "JustinGuitar 提供扒譜步驟與聽辨和弦進行的方法。"
      ],
      apps: [
        { app: "ultimate", role: "推薦", note: "付費版的減速與循環功能" },
        { app: "justinguitar", role: "搭配", note: "扒譜步驟與聽辨和弦進行的方法" }
      ]
    },
    {
      id: "speed", section: "4.6", title: "速度與準確度",
      symptoms: ["慢速能彈，加速後亂掉。", "快段落漏音、左右手不同步。"],
      recommend: "Rocksmith+。",
      reasons: [
        "Riff Repeater 可以把困難段落獨立出來，從慢速開始，達到準確率後逐步加速，正是「準確優先、漸進加速」的練習原則。",
        "動態難度也會自動把你拉回能掌握的難度。",
        "不用 Rocksmith+ 時，可用 Ultimate Guitar 的減速循環配合節拍器每次加速一點，手動做同樣的事。"
      ],
      apps: [
        { app: "rocksmith", role: "推薦", note: "Riff Repeater 與動態難度" },
        { app: "ultimate", role: "替代", note: "減速循環配合節拍器手動加速" }
      ]
    },
    {
      id: "plan", section: "4.7", title: "練習動力與計劃",
      symptoms: ["練習沒有規律。", "每次都彈會的曲子，不知道該練什麼。"],
      recommend: "Yousician，替代選擇是 Fender Play。",
      reasons: [
        "Yousician 的每日目標、連續練習記錄與挑戰，對維持習慣最有效。",
        "Fender Play 的路線式課程讓你每次打開都知道下一課是什麼。",
        "建議另外寫簡單的練習日誌，把時間分成暖身、技巧、曲目、自由彈奏四段，彌補應用不會跨曲目診斷的缺口。"
      ],
      apps: [
        { app: "yousician", role: "推薦", note: "每日目標與挑戰" },
        { app: "fender", role: "替代", note: "路線式課程，知道下一課是什麼" }
      ]
    }
  ];

  // 自我診斷題目：句子取自報告第 4 節各瓶頸的「症狀」。共 12 題。
  const questions = [
    { id: "q1", bottleneck: "rhythm", text: "跟節拍器能彈，跟歌就趕拍或拖拍。" },
    { id: "q2", bottleneck: "rhythm", text: "掃弦節奏型單調，切分與十六分音符不穩。" },
    { id: "q3", bottleneck: "chords", text: "單一和弦按得好，但換和弦時斷拍、悶音。" },
    { id: "q4", bottleneck: "chords", text: "封閉和弦換把時常不及。" },
    { id: "q5", bottleneck: "fretboard", text: "只會第一把位與一兩個音階指型。" },
    { id: "q6", bottleneck: "fretboard", text: "不知道自己在彈哪個音，無法在不同把位找到同一個音或和弦。" },
    { id: "q7", bottleneck: "theory", text: "會背音階，但即興時只會上下跑音階，沒有樂句感；也不清楚和弦與音階的關係。" },
    { id: "q8", bottleneck: "ear", text: "離開譜就不會彈。" },
    { id: "q9", bottleneck: "ear", text: "聽不出歌曲的和弦進行或旋律。" },
    { id: "q10", bottleneck: "speed", text: "慢速能彈，加速後亂掉。" },
    { id: "q11", bottleneck: "speed", text: "快段落漏音、左右手不同步。" },
    { id: "q12", bottleneck: "plan", text: "練習沒有規律，每次都彈會的曲子，不知道該練什麼。" }
  ];

  const answerLabels = ["不像我", "有點像", "很像", "完全就是我"];

  // 面向等級：數字只用於篩選與排序。
  const levels = { "有": 3, "部分偏有": 2.5, "部分": 2, "有限": 1, "未確認": 0.5, "無": 0 };

  // 報告第 2 節總表把「弱項診斷」與「個性化練習」寫在同一欄；
  // 這裡依同一欄原文拆成兩個面向，各自附上支撐的原句。
  const apps = [
    {
      id: "yousician", name: "Yousician",
      feedback: { level: "有", text: "有。以麥克風收音為主，也可用音訊介面輸入。判斷單音音高、和弦是否正確與節奏時值，逐音標示準確或偏早、偏晚。" },
      diagnosis: { level: "部分", text: "每首歌與每個練習有分數與星級，但不會給出跨曲目的弱項總結報告。" },
      plan: { level: "部分", text: "有技巧類練習與每日目標，學習路徑會依程度推進。" },
      combined: "部分",
      platform: "麥克風收音為主，也可用音訊介面輸入。報告未列出支援的裝置平台。",
      freeKind: "free", free: "免費版每日遊玩時間受限，部分曲目（如授權熱門歌曲）需較高階方案（限制方式曾多次調整，未確認當前細節）。",
      paid: "訂閱制，解除每日限制，較高階方案才開放授權熱門歌曲等完整曲庫；另有包含多種樂器的高階方案。年繳折算每月約 10 至 15 美元，月繳約 20 至 30 美元（未確認）。",
      annual: [120, 180], annualNote: "由「年繳折算每月約 10 至 15 美元」換算",
      fit: "喜歡遊戲化、需要每天有明確目標的人；想同時補強基礎技巧與節奏準確度的人。",
      pros: ["即時標示偏早或偏晚，對節奏紀律很有幫助。", "曲庫與技巧練習量大，有星級挑戰可以反覆刷。", "也有樂理與指板相關單元。"],
      cons: ["進階內容的深度不如專門課程。", "麥克風辨識在失真音色或快速段落容易誤判。", "免費版限時，遊戲化評分可能讓人追分數而忽略音色與動態。"]
    },
    {
      id: "rocksmith", name: "Rocksmith+",
      feedback: { level: "有", text: "有。電腦與遊戲主機可用專用導線或麥克風，手機與平板用麥克風。判斷音高、節奏、和弦，以及推弦、滑音、搥勾弦等技巧。" },
      diagnosis: { level: "部分偏有", text: "依各段落表現自動升降難度。沒有文字式的弱項分析報告。" },
      plan: { level: "部分偏有", text: "可針對單一段落循環、減速與逐步加速練習（Riff Repeater）。" },
      combined: "部分偏有",
      platform: "電腦與遊戲主機可用專用導線或麥克風；手機與平板用麥克風。各版本支援的地區、平台與辨識方式不同。",
      freeKind: "trial", free: "免費試用期（長度未確認），試用結束後無長期免費方案。",
      paid: "訂閱制，解鎖全部曲庫、課程與功能。年繳約 100 美元級距，月繳約 15 美元級距（未確認）。專用導線需另購。",
      annual: [100, 100], annualNote: "年繳約 100 美元級距",
      fit: "想用真實歌曲練到能完整演奏、特別是電吉他與搖滾流行曲風的學習者。",
      pros: ["動態難度會依段落表現自動調整。", "Riff Repeater 可以把卡住的段落拆出來，慢速循環後逐步加速，最接近「針對弱項的自動化練習」。", "能辨識推弦、滑音等技巧。", "接線時辨識穩定。"],
      cons: ["對樂理、即興與扒譜幫助有限。", "手機只用麥克風時，準確度較受環境影響。", "沒有長期免費版。", "曲風偏流行與搖滾，古典與指彈內容較少。"],
      highlight: "報告的首選推薦（電腦或遊戲主機搭配專用導線使用效果最佳）。"
    },
    {
      id: "simply", name: "Simply Guitar",
      feedback: { level: "有", text: "有。以麥克風收音，判斷單音與和弦是否正確、節奏是否跟上。" },
      diagnosis: { level: "部分", text: "答錯會重練，但內容偏入門，對中級的弱項訓練有限。" },
      plan: { level: "部分", text: "依你的回答與程度安排課程路徑。" },
      combined: "部分",
      platform: "以麥克風收音。報告未列出支援的裝置平台。",
      freeKind: "trial", free: "開頭幾課可免費試玩，另有免費試用期。",
      paid: "訂閱制，常與同公司其他樂器學習應用合併販售。年繳約 100 至 150 美元級距（未確認）。",
      annual: [100, 150], annualNote: "年繳約 100 至 150 美元級距",
      fit: "完全初學者或回鍋者，想低壓力重建基礎的人。",
      pros: ["介面友善，可用來快速檢查和弦按得是否乾淨。"],
      cons: ["內容以入門為主，中級很快就會覺得不夠。", "沒有針對中級技巧的深度訓練。", "對多數中級學習者性價比偏低。"]
    },
    {
      id: "fender", name: "Fender Play",
      feedback: { level: "有限", unconfirmed: true, text: "部分／有限：以影片為主，行動版可能有部分練習支援收音回饋（未確認）。" },
      diagnosis: { level: "無", text: "有進度追蹤，但不根據演奏數據診斷。" },
      plan: { level: "部分", text: "開始時選曲風與程度產生學習路徑；不會根據你的演奏調整計劃。" },
      combined: "部分",
      platform: "以影片為主；行動版可能有部分練習支援收音回饋（未確認）。",
      freeKind: "free", free: "免費試用期，有時有長期促銷；另有少量免費內容。",
      paid: "訂閱制，開放全部影片課程與歌曲教學。月繳約 10 至 20 美元，年繳約 90 至 150 美元（未確認）。",
      annual: [90, 150], annualNote: "年繳約 90 至 150 美元",
      fit: "想跟著高品質影片學歌與風格、偏好結構化課程的人。",
      pros: ["影片製作精良，曲風路線清楚。", "技巧示範（例如推弦、悶音、指法）講解直觀。"],
      cons: ["以影片為主，實時演奏反饋有限：行動版可能有部分練習支援收音回饋（未確認），多數內容的對錯仍要靠自己聽。", "中高級內容相對較少。", "不會根據你的演奏調整計劃。"]
    },
    {
      id: "guitartricks", name: "Guitar Tricks",
      feedback: { level: "無", text: "無。影片課程配合譜例、節拍器與減速播放。" },
      diagnosis: { level: "無", text: "無自動弱項診斷。" },
      plan: { level: "部分", text: "核心課程按程度分階段，可選曲風路線。" },
      combined: "部分",
      platform: "影片課程配合譜例、節拍器與減速播放。報告未列出支援的裝置平台。",
      freeKind: "free", free: "部分免費課程，以及免費試用期。",
      paid: "訂閱制，開放全部課程、歌曲教學與工具。月繳約 20 美元級距，年繳約 180 美元級距（未確認）。",
      annual: [180, 180], annualNote: "年繳約 180 美元級距",
      fit: "想要大量、系統化影片課程，涵蓋多種曲風與樂理的人。",
      pros: ["課程量非常大，有分級與曲風路線，中高級與樂理內容較豐富。", "歌曲教學詳盡，附譜例與減速工具。"],
      cons: ["沒有實時反饋，也不會診斷弱項。", "課程多，容易迷失方向，需要自己挑路線。", "月費在同類中偏高。"]
    },
    {
      id: "justinguitar", name: "JustinGuitar",
      feedback: { level: "未確認", unconfirmed: true, text: "未確認、範圍有限。應用內是否有收音式和弦或單音練習、能判斷什麼，均未確認；網站課程本身無實時反饋。" },
      diagnosis: { level: "無", text: "由學習者自評推進，非自動診斷；應用內有和弦練習記錄。" },
      plan: { level: "部分", text: "課程有明確分級與每級練習安排建議。" },
      combined: "部分",
      platform: "網站課程與應用。",
      freeKind: "free", free: "網站上初級、中級與藍調等系統課程免費；實用樂理課只有前幾級免費，後續需付費。",
      paid: "應用採訂閱制，解鎖完整歌曲庫與互動練習。年繳約 50 至 100 美元級距（未確認）；另售付費書籍與課程包。",
      annual: [50, 100], annualNote: "應用年繳約 50 至 100 美元級距",
      fit: "預算有限、想要有系統且教學思路清楚的人；想補樂理、即興、扒譜的人。",
      pros: ["網站的初級、中級、藍調即興與扒譜教學大多免費，教學順序與練習方法說明清楚；實用樂理課只有前幾級免費，後續需付費。", "強調練習習慣，例如一分鐘換和弦練習與練習日誌。"],
      cons: ["實時反饋未確認、範圍有限，基本上要靠自己聽。", "中級進度主要靠自評，自律性要求高。", "應用的進階功能需要付費。"]
    },
    {
      id: "ultimate", name: "Ultimate Guitar",
      feedback: { level: "無", unconfirmed: true, text: "無演奏辨識（未確認是否新增）。提供譜面同步播放、減速、循環段落、移調。" },
      diagnosis: { level: "無", text: "不分析你的演奏。" },
      plan: { level: "無", text: "只有收藏與練習工具。" },
      combined: "無",
      platform: "譜庫與練習工具：譜面同步播放、減速、循環段落、移調。報告未列出支援的裝置平台。",
      freeKind: "free", free: "社群上傳的和弦譜與文字六線譜可免費瀏覽。",
      paid: "付費訂閱解鎖官方互動譜、播放、減速、循環、離線與部分課程。年繳約 40 至 60 美元級距（未確認）。",
      annual: [40, 60], annualNote: "年繳約 40 至 60 美元級距",
      fit: "已能自學、主要需要譜與練習工具的人。",
      pros: ["譜量極大。", "付費版的減速、循環、移調對扒譜、練快段落、對照原曲很實用。"],
      cons: ["社群譜品質參差。", "沒有演奏辨識與診斷，本質是「工具加譜庫」而非教練。"]
    }
  ];

  const summary = [
    "能「聽你彈」並即時判對錯的是 Yousician、Rocksmith+、Simply Guitar。Fender Play 行動版與 JustinGuitar 應用是否有收音回饋、範圍多大，均未確認。",
    "能依你的表現自動調整練習內容的，以 Rocksmith+ 的動態難度最接近「弱項導向」。",
    "目前沒有任何一款能給出完整的文字弱項診斷報告。中級學習者仍需自己記錄與規劃。"
  ];

  const conclusion = "報告的首選推薦是 Rocksmith+（電腦或遊戲主機搭配專用導線使用效果最佳），建議搭配 JustinGuitar 網站課程補上樂理、即興與扒譜。訂閱前請先確認所在地區與使用平台是否支援。";

  return { source, bottlenecks, questions, answerLabels, levels, apps, summary, conclusion };
})();

if (typeof module === "object" && module.exports) module.exports = GuitarData;
