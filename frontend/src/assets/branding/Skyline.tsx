/** Original architectural line drawing. No departmental insignia. */
export function Skyline() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 448 108"
      className="skyline"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinejoin="round"
    >
      <path
        opacity=".22"
        fill="currentColor"
        stroke="none"
        d="M12 101V86h18V68h11v8h12V57h19v20h16V49h14v38h13V70h16v32h160V80h12V57h12v10h14V45h16v18h9V33h14v42h11V61h8v27h16V69h12v24h21v8Z"
      />
      <g opacity=".8">
        <path d="M4 103h436M23 107h210m34 0h125M17 87h25m303-60h34m-23-4h36M49 45h58M32 49h41m11-9h37M283 21q5-6 10 0 4-7 11-5m-33-3q4-4 8 0 2-5 7-4m22 23q4-4 8 0 3-6 9-4" />
        {[42, 74, 343, 393, 413].map((x, i) => (
          <g
            key={x}
            transform={'translate(' + x + ' ' + (i % 2 === 0 ? 0 : 7) + ')'}
          >
            <path
              fill="var(--surface)"
              d="M-14 93q-10-9 0-15-1-7 8-7 7-14 15 0 8-1 9 8 8 6-1 13Z"
            />
            <path d="M0 103V79m-7 4 7 6 9-9" />
          </g>
        ))}
      </g>
      <g fill="var(--surface)">
        <path d="M86 102V71h232v31Z" />
        <path d="M82 71l9-13h220l11 13ZM82 75h241v4H82Z" />
        {Array.from({ length: 18 }, (_, i) => (
          <g key={i} transform={'translate(' + (91 + i * 12.5) + ' 0)'}>
            <path d="M0 102V88q4-11 8 0v14m-6-2V89q2-6 4 0v11M0 65h8v5H0Z" />
          </g>
        ))}
        {[99, 156, 258, 308].map((x) => (
          <g key={x} transform={'translate(' + x + ' 0)'}>
            <path d="M-10 102V54h20v48Zm-2-48L0 40l12 14ZM0 40v-6M-13 57h26v3h-26Zm4 15h18M-9 76H9M-6 100V86q6-12 12 0v14M-5 69v-5q2-4 4 0v5m3 0v-5q2-4 4 0v5" />
          </g>
        ))}
        <path d="M181 103V69l24-20 25 20v34Zm-4-33 28-25 29 25M190 58V27h30v31Z" />
        <path d="M188 28h34l-5-7-5-2-7-15-7 15-5 2ZM205 5V0m-15 28-3-7h6Zm30 0-3-7h6ZM187 31h36v3h-36ZM193 49h24" />
        <circle cx="205" cy="41.5" r="6" />
        <path d="M205 37v5l3 1m-22 32 19-18 20 18M181 76h49v4h-49Zm13 27V91q11-20 22 0v12m-18 0V92q7-13 14 0v11m-26-3V86q2-5 4 0v14m30 0V86q2-5 4 0v14" />
        <circle cx="205" cy="69" r="3" />
      </g>
    </svg>
  )
}
