# NPC Market Buyers

Give your EveJS pilot someone to sell to. List ore, salvage or loot in **Sell Items** as usual. NPCs check eligible sell orders every 15 minutes and buy in batches. **My Orders** shows how much has sold, what’s left and why an item might be waiting.

[Download the latest release](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/releases/latest) · [Release notes](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/releases) · [EveJS Launcher](https://github.com/V0nCleef/evejs-launcher) · [Report an issue](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/issues)

![My Orders in Details view with partially sold Tritanium, overpriced Mexallon and Nocxium without a quote](screenshots/my-orders.png)

**Already using Buyers?** Close EVE, stop Game and Market, then back up the save, Market database and Buyers data together. In **EveJS Launcher 2.0.0 or newer**, open **Mods → Check mod updates**. Review the update and choose **Update** if offered. Existing orders stay listed on supported upgrades.

*Screenshots show the Windows EVE client with example orders, sales and alerts. Some views are cropped to the relevant panel.*

## Get started

1. Use [EveJS Launcher](https://github.com/V0nCleef/evejs-launcher/releases/latest) 2.0.0 or newer with a matching EveJS installation and client. These examples use EveJS **261130.2** and client **3724492**.
2. Close EVE and stop Game and Market. Download the **NPC-Market-Buyers** ZIP under **Assets**. Skip the source archives and leave the `.update.json` file to the launcher.
3. Choose **Mods → Add ZIP**, select the downloaded ZIP and enable Buyers. Start both services and log in.
4. Open **Mods → NPC Market Buyers** in game. If you already have sell orders, start with **My Orders**. Otherwise, post a timed sell order using **Sell Items**.

![My Orders with no active listings, Lyra asleep and the six dashboard tabs](screenshots/first-look.png)

*Lyra can doze off when there are no listings. Check the status at the top right to see whether buying is active or paused.*

<details>
<summary>Windows, Linux and Docker</summary>

Native installations on Windows and Linux use a compatible Market server. Buyers checks the Market files before changing them. If a file is unfamiliar, keep a backup and investigate the change before retrying.

**Managed Docker can update from 0.1.39.** Stop the entire managed project first. Review the Market image and helper changes in the launcher. If ownership, image identity or pending settlements block the update, keep the current installation and resolve the warning first. See [Docker compatibility](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/blob/main/DOCKER-PORT.md).

</details>

## Meet Lyra

<img align="right" width="270" src="screenshots/sale-summary.png" alt="Lyra showing a sample of five sales with 20,000 ISK gross, 1,500 tax and 18,500 net">

Lyra can tell you when the last unit sells, even with the Buyers window closed. Click **View activity** to see the individual sales behind the total.

Pop-ups are silent and **off by default**. Open **Lyra → When to notify** for this pilot.

- **Off** keeps the screen quiet. You can still keep her portrait in the menu.
- **Important only** alerts you when a payment needs attention.
- **Custom** lets you choose sale summaries, sold-out orders, blocked payments and buying resumed. Group sales over 15, 30 or 60 seconds.

<br clear="right">

**Try it without selling anything.** With Lyra enabled for your pilot and Buyers and the mod unmuted, choose a **Sample event** and press **Test pop-up**. This works even with **When to notify** set to **Off**. Your orders, wallet and notification preferences stay unchanged.

![Lyra tab with Buyers notification switches, shared appearance, positioning and a test pop-up](screenshots/lyra.png)

<details>
<summary>Move Lyra, change her uniform or mute just one mod</summary>

Use **Move Lyra** and drag her to a clear spot. **Reset position** brings her back. Choose your pilot’s faction or pick an Amarr, Caldari, Gallente or Minmatar uniform. You can also change the size and message duration or turn off animation.

Buyers works on its own. If you also use a compatible version of AutoMining, the two mods share Lyra’s appearance and position for that pilot. Right-click her during a pop-up to mute just one mod. To undo it, choose **Show pop-ups again** in that mod’s Lyra settings.

![Right-click menu with separate Hide pop-ups controls for Buyers and AutoMining](screenshots/mute.png)

</details>

## Price a stack of loot

In **Sell Items**, left-click the chart button to fill recommended prices. Right-click it to open **Automatic pricing**. Choose the recommended price or set a percentage above or below it. You still review the list and click **Sell**.

![Automatic pricing with manual prices protected and a 100,000 ISK example](screenshots/pricing.png)

Automatic filling starts off. **Keep manually edited prices** starts on. Buyers skips immediate sales and items without a quote. Your pricing preferences only affect your pilot’s form.

<details>
<summary>Where do the prices come from?</summary>

The default reference is **TQ trade hub**, starting at Jita in The Forge. If a usable hub quote is missing, Buyers tries **EVE average**, then an eligible local NPC buy offer. You can select EVE average directly. The order shows which source supplied the quote.

The server owner or a GM can change **Configure → Price source**. TQ and EVE average use public market data without an account login.

![Price source settings with trade region, hub station, quote age and history](screenshots/price-source.png)

</details>

## Read the odds

The two Tritanium listings above show why the asking price matters. The first is priced at the 4.10 ISK reference and shows a 35% chance. At 4.51 ISK, the second shows 20%. These percentages apply to a **chance of buying a batch** on a check. A successful check can leave plenty of stock for later.

| My Orders shows | What to check |
| --- | --- |
| **Fair price** | The order can be considered. A sale can take several checks. |
| **Over limit** | Compare your asking price with the reference. The default ceiling is 125%. |
| **No quote** | No usable reference was found. Increasing the buying chance won’t supply a missing price. |
| **Settlement recovery blocked** | A prior payment needs verification. New purchases wait to prevent a duplicate payment. |

<details>
<summary>Buying limits and offline purchases</summary>

In **Configure**, the server owner or a GM can choose **Unlimited** for no spending or volume caps, or **Limited** to apply budgets and volume limits. Both modes keep the price checks. The default chance at the reference price is 35%.

Offline buying starts off. Enable **Offline purchases** to catch up gradually on missed checks after restart using current prices and valid orders. Wallet income may be grouped. **Activity** keeps the individual sales without replaying them as pop-ups.

![Price rules with the reference chance, maximum price and warning levels](screenshots/price-rules.png)

</details>

<details>
<summary>Switch views or cancel an order</summary>

Use **Details**, **List** or **Icons** to compare listings. The dashboard shows up to 200 orders. Buyers still checks the full list.

**Cancel order** uses the game’s normal ownership and access checks. Unsold items return at the original station once any pending settlement clears. Broker fees aren’t refunded.

![Icons view with item quantities, price guidance and Cancel order controls](screenshots/icons.png)

</details>

## Follow the ISK

Open **Activity** for the quantity, price and net income on each sale. Use **Statistics** to compare net earnings, sales tax and your top sellers over time.

![Statistics over seven days with net earnings, sales tax and top selling items](screenshots/statistics.png)

<details>
<summary>See individual sales and offline purchases</summary>

Use **Recent activity** for the latest entries or switch to **Archive** for older transactions. Archived sales still count toward statistics.

![Activity list with completed sales and offline purchases](screenshots/activity.png)

</details>

<details>
<summary>What if a purchase was interrupted?</summary>

Buyers checks unfinished payments after restart. When the saved receipts prove what happened, recovery proceeds automatically. An owner or GM can also select **Check recovery** in Buyers.

If recovery stays blocked, keep the save, Market database and Buyers history together. Don’t delete receipts, reset the database or relist to force a retry. [Report the error](https://github.com/V0nCleef/EveJS-NPC-Market-Buyers/issues) with your versions and backend. Keep saves, wallet records and personal details out of public reports.

</details>
