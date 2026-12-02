"""Write mock/thread.html: a made-up discussion in the shape of a saved Hacker
News item page, so the viewers can be tried and shared without anyone's real
comments. Every name, comment and time below is invented.

Each line of THREAD is one comment: two spaces of indent per reply level, then
"user | age | English | 中文". The Chinese line is marked up the way a bilingual
translator extension marks it, so the cards show both.

    python3 experiments/hn-thread/mock/make-thread.py
"""

from html import escape
from pathlib import Path

STORY = {
    "id": "900001",
    "title": "Ask HN: How do you read a 300-comment thread?",
    "title_zh": "Ask HN：你怎麼讀一個 300 則留言的討論串？",
    "by": "quietlurker",
    "age": "6 hours ago",
    "score": "412 points",
    "text": (
        "Big threads are where the best stuff is, but I give up halfway down. Nested replies push "
        "the next top-level comment off the screen, and by the time I get back up I've lost track. "
        "What do you actually do?",
        "大型討論串常有最精彩的內容，但我總是看到一半就放棄。巢狀回覆把下一則頂層留言推出畫面，"
        "等我滑回來時已經不知道看到哪裡了。你們實際上都怎麼讀？",
    ),
}

THREAD = """
mapleandmoss | 5 hours ago | I collapse everything first, read only the top-level comments, then open the two or three that look interesting. | 我會先全部收合，只讀頂層留言，然後展開兩三則看起來有趣的。
  ferrocene | 5 hours ago | Same, but the collapse button is tiny and moves around as you go. | 一樣，但收合按鈕很小，而且一路看下去位置一直變。
    mapleandmoss | 4 hours ago | True. I keep a userscript that adds a big "next top-level" button on the right edge. | 沒錯。我用一個使用者腳本，在右邊加了一顆大的「下一則頂層」按鈕。
      ferrocene | 4 hours ago | Mind sharing it? | 可以分享嗎？
        mapleandmoss | 4 hours ago | It's twelve lines; it scrolls to the next comment whose indent is zero. Nothing clever. | 只有十二行，就是捲到下一則縮排為零的留言，沒什麼巧妙的。
    tidewater | 4 hours ago | The browser's "find" on the word "reply" is my poor man's version of that. | 我的窮人版做法是用瀏覽器搜尋「reply」這個字。
  oddjobber | 4 hours ago | The catch is that the best reply is often three levels down under a boring parent. | 問題是最好的回覆常常藏在一則無聊留言底下三層。
    lindqvist | 3 hours ago | That's my experience too. The good corrections are deep. | 我也是這樣。精彩的更正都在很深的地方。
      oddjobber | 3 hours ago | And the deeper they are, the fewer people see them, so they get fewer votes. | 而且越深越少人看到，得到的票就越少。
        hollis_k | 3 hours ago | A depth penalty on attention, basically. | 基本上就是注意力的深度懲罰。
          lindqvist | 2 hours ago | Someone should plot votes against depth for a few big threads. | 應該有人拿幾個大討論串畫一下票數和深度的關係。
            oddjobber | 2 hours ago | I'd read that post. Nested, of course. | 我會讀那篇文章。當然是巢狀的。
paperkite | 5 hours ago | Honest answer: I read the first screen and then jump to the comments with the most replies. | 老實說：我讀第一個畫面，然後跳去看回覆最多的留言。
  brightline | 4 hours ago | Reply count measures arguing, not quality. | 回覆數衡量的是爭論，不是品質。
    paperkite | 4 hours ago | Sometimes the arguing is the point. You learn where people disagree. | 有時候爭論才是重點，你會知道大家在哪裡意見分歧。
      brightline | 3 hours ago | Fair. I just want the disagreement without the fourth round of the same two people. | 有道理。我只是想看分歧，不想看同樣兩個人吵第四輪。
  stonefruit | 4 hours ago | I do the opposite and skip the busiest ones; they're usually a flame war. | 我相反，會跳過最熱鬧的，那些通常是筆戰。
nightjar | 5 hours ago | I open the thread in a reader view that shows only the top-level comments as cards, side by side. | 我用一種閱讀模式打開討論串，只把頂層留言做成卡片並排顯示。
  quietlurker | 4 hours ago | Which one? That sounds like exactly what I want. | 哪一個？聽起來正是我想要的。
    nightjar | 4 hours ago | One I hacked together. Cards for comments, replies to the right, siblings below. | 我自己拼湊的。留言做成卡片，回覆往右，同層往下。
      quietlurker | 3 hours ago | So it reads like a tree on its side. | 所以讀起來像一棵橫放的樹。
        nightjar | 3 hours ago | Yes, and you can rotate siblings so the next one slides into the first row. | 對，而且可以輪轉同層卡片，讓下一則滑進第一排。
          vellum | 3 hours ago | That's clever. No more scrolling past a 40-reply subthread to reach the next comment. | 這很聰明。不用再為了下一則留言捲過四十則回覆的子討論串。
            nightjar | 2 hours ago | That was the whole reason. My scroll wheel thanks me. | 這就是全部的原因。我的滑鼠滾輪很感謝我。
      halvard | 3 hours ago | Do the cards keep text selectable? Half the readers I've tried render to images. | 卡片裡的字可以選取嗎？我試過的閱讀器有一半是畫成圖片。
        nightjar | 3 hours ago | They're real HTML drawn into a canvas, so selection, links and find all still work. | 它們是畫進 canvas 的真正 HTML，所以選取、連結和搜尋都還能用。
          halvard | 2 hours ago | Then I'm interested. Copying a quote is half of how I use threads. | 那我有興趣。複製引文是我用討論串的一半方式。
  rookery | 4 hours ago | Side-by-side breaks down on a phone, though. | 不過並排在手機上就不行了。
    nightjar | 3 hours ago | Agreed, it's a desktop thing. On a phone I just read linearly. | 同意，這是桌面用的。在手機上我就照順序讀。
tidewater | 5 hours ago | Printing it. Seriously. A long thread on paper with a pen is the best focus I get all week. | 印出來。認真的。拿筆讀紙本長討論串，是我一週裡最專心的時候。
  ferrocene | 4 hours ago | How many pages was the last one? | 上一次印了幾頁？
    tidewater | 4 hours ago | Twenty-two. I regret nothing. | 二十二頁。毫不後悔。
      stonefruit | 3 hours ago | The trees regret something. | 樹木有點後悔。
        tidewater | 3 hours ago | Recycled paper, both sides. The trees and I have an understanding. | 再生紙，雙面印。樹木和我有共識。
  wrenfield | 4 hours ago | Paper also hides the vote counts, which honestly helps. | 紙本也藏起了票數，老實說這有幫助。
hollis_k | 4 hours ago | I search for the names of people I trust and read their comments first. | 我會搜尋我信任的人的名字，先讀他們的留言。
  brightline | 4 hours ago | That's a good way to build a bubble. | 這是製造同溫層的好方法。
    hollis_k | 3 hours ago | It's a starting point, not the whole meal. I read their replies too, including the ones that disagree. | 這只是起點，不是全部。我也會讀他們底下的回覆，包括反對的。
      brightline | 3 hours ago | Okay, that's more reasonable than it sounded. | 好吧，比聽起來合理。
  pellucid | 3 hours ago | I keep a small list too. Mostly people who correct themselves in public. | 我也有一份小清單，大多是會公開更正自己的人。
    hollis_k | 3 hours ago | That's the best signal there is. | 這是最好的指標。
wrenfield | 4 hours ago | Unpopular opinion: you don't need to read it all. Read until you stop learning, then stop. | 不受歡迎的看法：你不需要全部讀完。讀到學不到東西就停下來。
  oddjobber | 4 hours ago | The trouble is that you can't know you've stopped learning until later. | 麻煩的是，你要事後才知道自己已經學不到東西了。
    wrenfield | 3 hours ago | Diminishing returns are usually obvious after the first few screens. | 收益遞減通常在前幾個畫面之後就很明顯了。
      oddjobber | 3 hours ago | Except when comment 280 is the author of the library showing up. | 除非第 280 則是那個函式庫的作者本人現身。
        wrenfield | 2 hours ago | Fair. That's what search is for. | 有道理，這就是搜尋的用途。
          pellucid | 2 hours ago | Searching for "author here" is a real trick. | 搜尋「author here」是個真的有用的技巧。
            wrenfield | 1 hour ago | Adding that to my list. | 加進我的清單了。
vellum | 4 hours ago | I wish threads had an outline view like a long document: one line per top-level comment. | 我希望討論串有像長文件一樣的大綱模式：每則頂層留言一行。
  rookery | 3 hours ago | Email clients solved this decades ago with threaded views. | 電子郵件程式幾十年前就用對話串檢視解決了這個問題。
    vellum | 3 hours ago | And somehow we forgot. | 而我們不知怎麼就忘了。
      halvard | 2 hours ago | Usenet readers had a key to jump to the next unread thread. Muscle memory never left. | Usenet 閱讀器有一個鍵可以跳到下一個未讀串。肌肉記憶一直都在。
        rookery | 2 hours ago | The best readers marked a subthread as read once you'd skipped it, too. | 最好的閱讀器在你跳過一個子串後也會把它標成已讀。
  lantern_ops | 3 hours ago | A first line per comment would be enough for me to decide what to open. | 每則留言顯示第一行，就足夠讓我決定要展開哪一則了。
stonefruit | 4 hours ago | I read the thread twice: once quickly for the shape, once slowly for the parts that matter. | 我讀兩遍：一遍快速看整體形狀，一遍慢慢讀重要的部分。
  quietlurker | 3 hours ago | What does "the shape" look like to you? | 對你來說「形狀」是什麼樣子？
    stonefruit | 3 hours ago | Where the big subthreads are, who's arguing with whom, where it goes off topic. | 大的子討論串在哪裡、誰在和誰爭論、在哪裡離題了。
      lantern_ops | 2 hours ago | That's basically a map. A graph view of the reply tree would give you that at a glance. | 這基本上就是一張地圖。回覆樹的圖譜檢視可以讓你一眼看到。
        stonefruit | 2 hours ago | As long as I can click from the map back into the text. | 只要我能從地圖點回文字就好。
          lantern_ops | 1 hour ago | Light up a branch in the graph, then drop back to the reading view with that line first. | 在圖譜裡點亮一條分支，再回到閱讀模式，讓那一列排在最前面。
            stonefruit | 1 hour ago | Okay, now you're describing something I'd use. | 好，你現在描述的是我會用的東西。
pellucid | 3 hours ago | Mute words. Half of every big thread is the same three side debates. | 靜音關鍵字。每個大討論串有一半是同樣的三個旁支爭論。
  mapleandmoss | 3 hours ago | Which three? | 哪三個？
    pellucid | 3 hours ago | Licensing, whether the title is clickbait, and someone's favourite language. | 授權、標題是不是釣魚，還有某人最愛的程式語言。
      ferrocene | 2 hours ago | You forgot "the website is slow". | 你漏了「網站很慢」。
        pellucid | 2 hours ago | That one I actually want to know about. | 那個我其實想知道。
lantern_ops | 3 hours ago | Keyboard only. j and k to move between comments, a key to collapse, and I'm fast. | 只用鍵盤。j 和 k 在留言間移動，一個鍵收合，我就很快。
  halvard | 2 hours ago | Which extension gives you that? | 哪個擴充功能有這個？
    lantern_ops | 2 hours ago | A small one I keep around. Every site should ship these keys anyway. | 我自己留著的小工具。反正每個網站都應該內建這些按鍵。
  wrenfield | 2 hours ago | Arrow keys that follow the thread order are underrated. | 照著討論串順序走的方向鍵被低估了。
brightline | 3 hours ago | I mostly read the replies to my own comments and nothing else. | 我大多只讀自己留言底下的回覆，其他都不看。
  vellum | 2 hours ago | Honest, at least. | 至少很誠實。
halvard | 2 hours ago | Late to this, but: translation matters too. I read half of these threads with a side-by-side translation. | 有點晚了，但翻譯也很重要。這些討論串我有一半是開著對照翻譯讀的。
  rookery | 2 hours ago | Does the translation keep up when you collapse and expand? | 收合再展開時，翻譯跟得上嗎？
    halvard | 1 hour ago | Mostly. It's the slang that breaks it, not the layout. | 大致可以。會出錯的是俚語，不是版面。
ferrocene | 2 hours ago | I give myself a time box. Twenty minutes, then I close it no matter where I am. | 我給自己設時間限制。二十分鐘，不管看到哪裡都關掉。
  tidewater | 1 hour ago | And then come back the next day to find it's doubled. | 然後隔天回來發現它又多了一倍。
    ferrocene | 1 hour ago | That's what the time box is for. | 這就是設時間限制的原因。
rookery | 1 hour ago | Reading this thread nested, at 300 comments, about reading threads at 300 comments. Very meta. | 用巢狀方式讀這個三百則留言、講怎麼讀三百則留言的討論串，非常後設。
  quietlurker | 1 hour ago | I'll admit I gave up halfway down this one too. | 我承認這一串我也讀到一半就放棄了。
"""


def comment_rows():
    rows, n = [], 900100
    for line in THREAD.strip("\n").splitlines():
        if not line.strip():
            continue
        depth = (len(line) - len(line.lstrip(" "))) // 2
        user, age, en, zh = (part.strip() for part in line.strip().split(" | "))
        n += 1
        rows.append(
            f'<tr class="athing comtr" id="{n}"><td><table border="0"><tr>'
            f'<td class="ind" indent="{depth}"></td><td class="default">'
            f'<div><span class="comhead"><a href="user?id={escape(user)}" class="hnuser">{escape(user)}</a> '
            f'<span class="age">{escape(age)}</span></span></div>'
            f'<div class="comment"><div class="commtext c00">{escape(en)}{tr(zh)}</div></div>'
            f"</td></tr></table></td></tr>"
        )
    return rows


def tr(zh):
    return (
        '<span class="translated-content-wrapper"><br>'
        f'<span class="translated-block-content">{escape(zh)}</span></span>'
    )


def page():
    s = STORY
    en, zh = s["text"]
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>{escape(s["title"])} (mock thread)</title></head>
<body>
<!-- Mock data for the hn-thread viewers. Every name, comment and time here is
     made up; generated by mock/make-thread.py. -->
<table class="fatitem">
<tr class="athing submission" id="{s["id"]}"><td class="title"><span class="titleline"><a href="#">{escape(s["title"])}{tr(s["title_zh"])}</a></span></td></tr>
<tr><td class="subtext"><span class="subline"><span class="score">{s["score"]}</span> by <a href="user?id={s["by"]}" class="hnuser">{s["by"]}</a> <span class="age">{s["age"]}</span></span></td></tr>
<tr><td><div class="toptext">{escape(en)}{tr(zh)}</div></td></tr>
</table>
<table class="comment-tree">
{chr(10).join(comment_rows())}
</table>
</body>
</html>
"""


out = Path(__file__).with_name("thread.html")
out.write_text(page(), encoding="utf-8")
print(f"wrote {out} ({len(comment_rows())} comments)")
