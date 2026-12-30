/**
 * PES Ultimate GAME ratings (editorial estimates, not official statistics).
 * Kept apart from roster facts so a transfer never touches ratings.
 */
const R: Record<number, string> = {
  91: "Kylian Mbappé|Erling Haaland",
  90: "Lamine Yamal|Ousmane Dembélé|Harry Kane|Rodri",
  89: "Jude Bellingham|Vinícius Júnior|Pedri|Vitinha|Raphinha|Michael Olise|Thibaut Courtois",
  88: "Federico Valverde|Achraf Hakimi|Virgil van Dijk|Alisson Becker|Gianluigi Donnarumma|Declan Rice|Joshua Kimmich|Lautaro Martínez|Khvicha Kvaratskhelia|Florian Wirtz|Jamal Musiala",
  87: "Bukayo Saka|William Saliba|Cole Palmer|Nuno Mendes|Gabriel Magalhães|David Raya|João Neves|Luis Díaz|Alexander Isak|Nicolò Barella|Martin Ødegaard",
  86: "Alessandro Bastoni|Bruno Fernandes|Phil Foden|Rúben Dias|Moisés Caicedo|Frenkie de Jong|Jules Koundé|Marquinhos|Trent Alexander-Arnold|Mike Maignan|Désiré Doué|Bremer|Manuel Neuer|Viktor Gyökeres|Enzo Fernández",
  85: "Aurélien Tchouaméni|Arda Güler|Pau Cubarsí|Alexis Mac Allister|Dominik Szoboszlai|Joško Gvardiol|Alphonso Davies|Dayot Upamecano|Jonathan Tah|Kenan Yıldız|Hakan Çalhanoğlu|Marcus Thuram|Federico Dimarco|Ryan Gravenberch|Christian Pulisic|Bruno Guimarães|Serhou Guirassy|Gregor Kobel|Emiliano Martínez",
  84: "Ibrahima Konaté|Antonio Rüdiger|Éder Militão|Bernardo Silva|Dani Olmo|Nico Schlotterbeck|Fabián Ruiz|Willian Pacho|Rafael Leão|Antoine Semenyo|Bryan Mbeumo|Matheus Cunha|Eberechi Eze|Jurriën Timber|Morgan Rogers|Marc Guéhi|Gonçalo Ramos|Bradley Barcola",
  83: "Luka Modrić|Adrien Rabiot|Fermín López|Gavi|Martín Zubimendi|Kai Havertz|Jérémy Doku|Rayan Cherki|Hugo Ekitike|Reece James|Kobbie Mainoo|Matthijs de Ligt|John Stones|Manuel Akanji|Marcus Rashford|Anthony Gordon|Cody Gakpo|Ferran Torres|Pedro Neto|Aleksandar Pavlović",
};
export const RATING_OVERRIDES = new Map<string, number>(
  Object.entries(R).flatMap(([ovr, names]) => names.split("|").map((n) => [n, +ovr] as [string, number])),
);
