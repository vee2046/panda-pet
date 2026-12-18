(function (global) {
  'use strict';

  const PANDA_SVG = `
<svg class="pp-svg" viewBox="0 0 350 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="大熊猫幼崽">
  <defs>
    <radialGradient id="ppFur" cx="42%" cy="28%" r="80%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="60%" stop-color="#fafaf6"/>
      <stop offset="100%" stop-color="#e8e8e0"/>
    </radialGradient>
    <radialGradient id="ppDark" cx="34%" cy="26%" r="82%">
      <stop offset="0%" stop-color="#4a4f57"/>
      <stop offset="55%" stop-color="#34383f"/>
      <stop offset="100%" stop-color="#22252a"/>
    </radialGradient>
    <style>
      .pp-svg { display: block; width: 100%; height: 100%; overflow: visible; }
      .pp-breath {
        animation: ppBreath 4.8s ease-in-out infinite;
        transform-box: fill-box;
        transform-origin: center bottom;
      }
      @keyframes ppBreath {
        0%, 100% { transform: scale(1, 1); }
        50% { transform: scale(1.012, 1.022); }
      }
      .pp-head {
        animation: ppSway 8s ease-in-out infinite;
        transform-box: fill-box;
        transform-origin: 50% 96%;
      }
      @keyframes ppSway {
        0%, 100% { transform: rotate(-1.5deg); }
        50% { transform: rotate(1.5deg); }
      }
      .pp-eye {
        animation: ppBlink 6.4s infinite;
        transform-box: fill-box;
        transform-origin: center;
      }
      @keyframes ppBlink {
        0%, 92%, 100% { transform: scaleY(1); }
        95%, 97% { transform: scaleY(0.06); }
      }
      .pp-ear-l {
        animation: ppWiggle 9.5s ease-in-out infinite;
        transform-box: fill-box;
        transform-origin: center bottom;
      }
      .pp-ear-r {
        animation: ppWiggle 9.5s ease-in-out infinite 1.4s;
        transform-box: fill-box;
        transform-origin: center bottom;
      }
      @keyframes ppWiggle {
        0%, 90%, 100% { transform: rotate(0deg); }
        93% { transform: rotate(-5deg); }
        96% { transform: rotate(3deg); }
      }
      .pp-sparkle {
        animation: ppTwinkle 3.6s ease-in-out infinite;
        transform-box: fill-box;
        transform-origin: center;
      }
      .pp-sparkle.pp-delay { animation-delay: 1.6s; }
      @keyframes ppTwinkle {
        0%, 100% { opacity: 0.25; transform: scale(0.86); }
        50% { opacity: 0.9; transform: scale(1.08); }
      }
      .pp-shadow {
        animation: ppShadow 4.8s ease-in-out infinite;
        transform-box: fill-box;
        transform-origin: center;
      }
      @keyframes ppShadow {
        0%, 100% { transform: scaleX(1); opacity: 0.14; }
        50% { transform: scaleX(1.035); opacity: 0.1; }
      }
      @media (prefers-reduced-motion: reduce) {
        .pp-breath, .pp-head, .pp-eye, .pp-ear-l, .pp-ear-r, .pp-sparkle, .pp-shadow { animation: none !important; }
      }
    </style>
  </defs>

  <ellipse class="pp-shadow" cx="175" cy="272" rx="94" ry="12" fill="#000000" opacity="0.14"/>

  <g class="pp-breath">
    <ellipse cx="126" cy="248" rx="34" ry="23" fill="url(#ppDark)"/>
    <ellipse cx="224" cy="248" rx="34" ry="23" fill="url(#ppDark)"/>
    <ellipse cx="175" cy="212" rx="80" ry="63" fill="url(#ppFur)"/>

    <g class="pp-arm-l">
      <ellipse cx="101" cy="208" rx="21" ry="36" fill="url(#ppDark)" transform="rotate(12 101 208)"/>
      <ellipse cx="95" cy="238" rx="15" ry="12" fill="#4d525a" opacity="0.95"/>
    </g>
    <g class="pp-arm-r">
      <ellipse cx="249" cy="208" rx="21" ry="36" fill="url(#ppDark)" transform="rotate(-12 249 208)"/>
      <ellipse cx="255" cy="238" rx="15" ry="12" fill="#4d525a" opacity="0.95"/>
    </g>

    <g class="pp-head">
      <ellipse class="pp-ear-l" cx="116" cy="82" rx="29" ry="27" fill="url(#ppDark)"/>
      <ellipse class="pp-ear-r" cx="234" cy="82" rx="29" ry="27" fill="url(#ppDark)"/>
      <ellipse cx="120" cy="86" rx="14" ry="13" fill="#4e535b" opacity="0.8"/>
      <ellipse cx="238" cy="86" rx="14" ry="13" fill="#4e535b" opacity="0.8"/>

      <ellipse cx="175" cy="134" rx="90" ry="76" fill="url(#ppFur)"/>

      <ellipse cx="141" cy="132" rx="25" ry="29" fill="url(#ppDark)" transform="rotate(-16 141 132)"/>
      <ellipse cx="209" cy="132" rx="25" ry="29" fill="url(#ppDark)" transform="rotate(16 209 132)"/>

      <g class="pp-eye">
        <ellipse cx="145" cy="133" rx="9.5" ry="10.5" fill="#ffffff"/>
        <ellipse cx="146" cy="134" rx="6" ry="7.4" fill="#14171b"/>
        <circle cx="148.4" cy="130.2" r="2.2" fill="#ffffff"/>
      </g>
      <g class="pp-eye">
        <ellipse cx="205" cy="133" rx="9.5" ry="10.5" fill="#ffffff"/>
        <ellipse cx="204" cy="134" rx="6" ry="7.4" fill="#14171b"/>
        <circle cx="201.6" cy="130.2" r="2.2" fill="#ffffff"/>
      </g>

      <path d="M166 163 q9 -6 18 0 q-2.5 9.5 -9 9.5 q-6.5 0 -9 -9.5 z" fill="#2c3037"/>
      <path d="M175 175 C 172 182, 166 185, 162 180" stroke="#2c3037" stroke-width="2.6" stroke-linecap="round" fill="none"/>
      <path d="M175 175 C 178 182, 184 185, 188 180" stroke="#2c3037" stroke-width="2.6" stroke-linecap="round" fill="none"/>

      <ellipse cx="115" cy="165" rx="12" ry="7" fill="#f2a3a3" opacity="0.5"/>
      <ellipse cx="235" cy="165" rx="12" ry="7" fill="#f2a3a3" opacity="0.5"/>
    </g>
  </g>

  <g class="pp-sparkle">
    <path d="M296 73 L299 81 L307 84 L299 87 L296 95 L293 87 L285 84 L293 81 Z" fill="#ffcf70" opacity="0.9"/>
  </g>
  <g class="pp-sparkle pp-delay">
    <path d="M54 104 L56.5 109 L61.5 111.5 L56.5 114 L54 119 L51.5 114 L46.5 111.5 L51.5 109 Z" fill="#8fdcb0" opacity="0.9"/>
  </g>
</svg>`;

  if (global) global.PANDA_SVG = PANDA_SVG;
  if (typeof module !== 'undefined' && module.exports) module.exports = { PANDA_SVG };
})(typeof window !== 'undefined' ? window : null);