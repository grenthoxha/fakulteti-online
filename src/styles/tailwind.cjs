const brand = {50:'#eff6ff',100:'#dcecff',200:'#bedbff',300:'#93c3ff',400:'#5ba3f5',500:'#2879d8',600:'#1557b0',700:'#10458c',800:'#10396c',900:'#0c294c',950:'#07182d'};
module.exports = {
  content: ['./src/**/*.{js,html,ts}', './assets/*.js', '!./assets/web-*.min.js'],
  darkMode:'class',
  theme:{extend:{colors:{brand,indigo:brand},fontFamily:{sans:['Inter','system-ui','sans-serif']}}}
};
