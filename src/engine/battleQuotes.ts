/**
 * 80 medieval chronicle battle phrases (20 per outcome) for War Reports.
 * Placeholders: {target}, {attacker}, {ruler}
 */

const OFFENSIVE_VICTORY: string[] = [
  'Our banners rose above the shattered keep of {target} as dusk settled over the valley.',
  'The shieldwall of {attacker} broke {ruler}\'s line at the river crossing and took {target} by storm.',
  'Siege engines hammered the outer gate of {target} until the defenders laid down their arms.',
  'A decisive cavalry flank turned the tide before noon, delivering {target} to {attacker}.',
  'Arrow volleys darkened the sky over {target}, clearing the ramparts for our final charge.',
  'After fierce street-to-street fighting, the keep of {target} yielded to our vanguard.',
  '{ruler}\'s garrison fought bravely, yet could not withstand the disciplined ranks of {attacker}.',
  'Our sappers undermined the eastern tower of {target}, opening the breach that sealed victory.',
  'By torchlight and trumpet call, the standard of {attacker} was planted atop {target}.',
  'The defenders of {target} broke and fled when their inner barricade collapsed in flames.',
  'Pike and steel prevailed on the approaches to {target}, securing the province for our crown.',
  'From dawn skirmish to evening surrender, {attacker} outmaneuvered {ruler} at every turn.',
  'Heavy crossbow fire shattered {target}\'s heavy infantry before our footmen claimed the courtyard.',
  'The iron bells of {target} tolled in surrender as our host marched through the main arch.',
  'Through mud and rain, the soldiers of {attacker} pressed forward until {target} was ours.',
  '{ruler} abandoned the ramparts at twilight, leaving {target} under the banner of {attacker}.',
  'A relentless siege starved the defenders of resolve, and {target} fell without a second dawn.',
  'Our combined regiments overwhelmed the battlements of {target} in a textbook assault.',
  'Songs of the storming of {target} will echo in the halls of {attacker} for generations.',
  'With walls breached and granaries seized, {target} bowed before the might of {attacker}.',
];

const OFFENSIVE_DEFEAT: string[] = [
  'The stone ramparts of {target} held firm, forcing the battered host of {attacker} to withdraw.',
  '{ruler}\'s archers rained fire from the heights of {target}, breaking our advance at the ditch.',
  'Thick defenses and stubborn pikemen turned back every assault on the gates of {target}.',
  'Our siege lines faltered under relentless sorties from {target}, compelling a grim retreat.',
  'Night fell on a costly stalemate, and {attacker}\'s captains sounded the horn to fall back.',
  'The steep approaches of {target} blunted our cavalry charge and shattered our momentum.',
  '{ruler} rallied the garrison at the breached wall, driving our vanguard back across the border.',
  'Boiling pitch and steady crossbow volleys kept {target} beyond our grasp this day.',
  'Exhausted and low on shafts, the host of {attacker} withdrew from the shadow of {target}.',
  'A sudden flank counterattack from {target}\'s reserve scattered our forward regiments.',
  'Our rams splintered against the ironbound gates of {target}, forcing an orderly retreat.',
  'The defenders of {target} fought with desperate fury, holding every tower until dusk.',
  'Heavy losses at the outer palisade convinced our commanders to spare the remaining troops.',
  '{ruler}\'s fortified keep proved too strong for this campaign; {attacker} marches home to regroup.',
  'Mist and arrows turned the fields before {target} into a graveyard for our vanguard.',
  'Though our soldiers reached the inner courtyard of {target}, fresh enemy reserves pushed us out.',
  'The walls of {target} stood unbroken as {attacker} pulled back to tend its wounded.',
  'Our assault lacked the breach needed to crack {target}\'s inner defenses.',
  'Defiant horns sounded from the keep of {target} as our banners retreated over the ridge.',
  'Fortune favored {ruler} on this field; {target} remains unconquered for now.',
];

const DEFENSIVE_VICTORY: string[] = [
  'Our watchtowers and garrison broke the siege of {attacker} and saved {target}!',
  'The shieldwall at the gates of {target} stood like granite until {attacker} fled the field.',
  'Volleys from our ramparts decimated {attacker}\'s vanguard before they could scale the walls.',
  'A timely sally from the postern gate shattered {attacker}\'s siege camp outside {target}.',
  'Though {attacker} struck hard at dawn, the defenders of {target} held every inch of stone.',
  'Our pikemen met the enemy charge head-on, sending {attacker} reeling back across the border.',
  'The bells of {target} rang in triumph as {attacker}\'s broken host withdrew into the hills.',
  'Steel, courage, and high walls kept {target} safe from the fury of {attacker}.',
  'Every ladder thrown against {target} was cast down until {attacker} abandoned the assault.',
  'Our crossbowmen picked off {attacker}\'s officers, leaving the invaders in disarray.',
  'Fire and grit carried the day — {target} stands proud and unbroken against {attacker}.',
  '{attacker} underestimated the resolve of {target}\'s garrison and paid dearly for it.',
  'From the keep battlements to the outer ditch, our soldiers outfought {attacker} at every clash.',
  'Smoke cleared over {target} to reveal our banner still flying and {attacker} in full retreat.',
  'Our reserve flank slammed into {attacker}\'s rear, turning a bitter siege into a rout.',
  'The stone towers of {target} withstood every blow while our archers bled {attacker} dry.',
  'Townsfolk cheered from the courtyard as the last banners of {attacker} vanished over the ridge.',
  'Disciplined volleys and sturdy shields preserved {target} without yielding the inner gate.',
  '{attacker} marched expecting easy plunder, only to shatter against the walls of {target}.',
  'Chronicles will remember how {target} defied the full host of {attacker} and emerged victorious.',
];

const DEFENSIVE_DEFEAT: string[] = [
  '{attacker} overwhelmed the walls of {target}, pillaging half our Treasury before withdrawing.',
  'Despite a heroic stand at the gate, {attacker} forced a breach and sacked {target}.',
  'Outnumbered on every wall, the garrison of {target} fell before the relentless push of {attacker}.',
  'Flames rose from the workshops of {target} as {attacker} broke through our final barricade.',
  '{attacker}\'s siege engines cracked our outer towers, leaving {target} open to plunder.',
  'Our defenders fought to the last spear, yet {attacker} carried the courtyard of {target}.',
  'A dark day for the realm: {attacker} stormed {target} and hauled away half our stores.',
  'Heavy enemy cavalry swept the outer defenses of {target}, sealing a bitter defeat.',
  'With the watchtowers silenced, {attacker} poured into {target} and left ruin in their wake.',
  'Smoke hung thick over {target} as {attacker} departed with chests of our hard-won goods.',
  'Our garrison was cut down defending the keep, and {target} suffered grievous damage.',
  '{attacker}\'s relentless volleys cleared the battlements of {target} before the final breach.',
  'The iron gate of {target} gave way at dusk, and {attacker} ransacked the settlement.',
  'Broken shields and smoldering roofs mark the price {target} paid to {attacker} today.',
  'Though our soldiers sold their lives dearly, {attacker} proved too strong for {target}.',
  'Our fortifications crumbled under {attacker}\'s assault, forcing the townsfolk to shelter in the keep.',
  '{target} endured a brutal raid; half the realm\'s treasury was lost to {attacker}\'s wagons.',
  'The banners of {attacker} swept through {target}\'s square before retreating with their spoils.',
  'Grief settles over {target} tonight as masons survey the buildings smashed by {attacker}.',
  '{attacker} broke our line and left {target} scarred — we must rebuild and fortify stronger.',
];

export function pickBattleChronicleQuote(
  kind: 'conquest' | 'defense',
  victory: boolean,
  vars: { target: string; attacker: string; ruler: string },
  seed: number,
): string {
  const pool =
    kind === 'conquest'
      ? victory
        ? OFFENSIVE_VICTORY
        : OFFENSIVE_DEFEAT
      : victory
        ? DEFENSIVE_VICTORY
        : DEFENSIVE_DEFEAT;
  const idx = Math.abs(Math.floor(seed)) % pool.length;
  return pool[idx]
    .replace(/\{target\}/g, vars.target)
    .replace(/\{attacker\}/g, vars.attacker)
    .replace(/\{ruler\}/g, vars.ruler);
}
