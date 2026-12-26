# Guild Market shoe giveaway

Use one official Instagram post for entries. The public web page at
`/market/giveaway` points to that post without a Guild login. There is no
entry form, follow verification, drawing or winner notification in the app.
Count valid entries on Instagram according to the posted rules. A page visit
or button tap alone does not count.

## Before launch

1. Confirm the pair, size, condition, entry period, eligibility, guardian requirements, selection method and winner contact process. Use an approved photo of the prize.
2. Add that photo to `public/giveaways/` using a simple filename. Check the page and the image in the preview deployment.
3. Put the instructions and official rules on the approved Instagram post. Keep public comments free of contact and shipping details. Copy the direct link without sharing parameters.
4. Set the server variables below. Keep activation off until Matt approves it. These values are read on the server and never need a client-side prefix.

| Server variable | Expected value |
| --- | --- |
| GUILD_SHOE_PRIZE | Shoe model, condition and size |
| GUILD_SHOE_PHOTO | Local path such as `/giveaways/pair.webp` |
| GUILD_SHOE_POST | Direct `https://www.instagram.com/p/POST_CODE/` or `https://www.instagram.com/reel/POST_CODE/` |
| GUILD_SHOE_START | UTC start in `YYYY-MM-DDTHH:mm:ssZ` format |
| GUILD_SHOE_END | UTC cutoff in the same format, exclusive |
| GUILD_SHOE_GIVEAWAY_ENABLED | Exactly `true` to enable the scheduled window |

## Check the live path

Open the web page signed out on an iPhone in Safari and the Instagram browser.
Confirm the image, Eastern deadline and destination post. Test the return to
Market and open a shoe story. Check a narrow phone, a 1000px window and desktop.
The web Market banner should appear only during the window. After the cutoff,
refresh the page and also tap a previously opened tab. Both should show the
closed page. Closing the web page does not close comments on Instagram.
