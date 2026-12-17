import type { FacilityType } from "../types/city";

interface BuildingThumbnailProps {
  facility: FacilityType;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function BuildingThumbnail({
  facility,
  size = "md",
  className = "",
}: BuildingThumbnailProps) {
  const pixelSize = size === "sm" ? 28 : size === "lg" ? 52 : 38;

  switch (facility) {
    case "housing":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          <path d="M12 24L24 13L36 24V38H12V24Z" fill="#38bdf8" fillOpacity="0.2" />
          <path
            d="M9 25L24 12L39 25"
            stroke="#38bdf8"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M14 24V38C14 38.5 14.5 39 15 39H33C33.5 39 34 38.5 34 38V24"
            stroke="#94a3b8"
            strokeWidth="2.5"
          />
          <rect x="20" y="27" width="8" height="12" rx="1" fill="#0284c7" />
          <rect x="18" y="19" width="4" height="4" rx="0.5" fill="#fef08a" />
          <rect x="26" y="19" width="4" height="4" rx="0.5" fill="#fef08a" />
          <path d="M31 16V13H34V18" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case "market":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          {/* Awning */}
          <path
            d="M10 20L13 14H35L38 20C38 22 36.5 23 35 23C33.5 23 32.5 22 32 20.5C31.5 22 30.5 23 29 23C27.5 23 26.5 22 26 20.5C25.5 22 24.5 23 23 23C21.5 23 20.5 22 20 20.5C19.5 22 18.5 23 17 23C15.5 23 14.5 22 14 20.5C13.5 22 12 23 10 20Z"
            fill="#f59e0b"
          />
          <path
            d="M14 14L15.5 20M20 14L21 20M26 14L26 20M32 14L31 20"
            stroke="#b45309"
            strokeWidth="1.5"
          />
          {/* Body */}
          <rect x="12" y="22" width="24" height="17" rx="1.5" fill="#334155" />
          {/* Glass window & Door */}
          <rect x="14" y="25" width="8" height="8" rx="1" fill="#7dd3fc" fillOpacity="0.8" />
          <rect x="25" y="25" width="9" height="14" rx="1" fill="#0284c7" />
        </svg>
      );

    case "workshop":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          {/* Sawtooth Roof & Factory Body */}
          <path
            d="M11 25L18 17V23L25 17V23L32 17V39H11V25Z"
            fill="#f97316"
            fillOpacity="0.25"
          />
          <path
            d="M10 26L18 17V23L26 17V23L34 17V39H10V26Z"
            stroke="#f97316"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* Smokestack */}
          <rect x="30" y="11" width="5" height="12" fill="#64748b" />
          <circle cx="32.5" cy="8.5" r="2.5" fill="#cbd5e1" fillOpacity="0.5" />
          {/* Industrial window panes */}
          <rect x="14" y="27" width="5" height="5" fill="#fef08a" />
          <rect x="22" y="27" width="5" height="5" fill="#fef08a" />
        </svg>
      );

    case "clinic":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          {/* Main Hospital building */}
          <rect x="12" y="16" width="24" height="23" rx="2" fill="#10b981" fillOpacity="0.15" />
          <rect x="12" y="16" width="24" height="23" rx="2" stroke="#10b981" strokeWidth="2.5" />
          {/* Medical Red/Green Cross Badge */}
          <rect x="22" y="20" width="4" height="10" rx="1" fill="#10b981" />
          <rect x="19" y="23" width="10" height="4" rx="1" fill="#10b981" />
          {/* Automatic sliding doors */}
          <rect x="20" y="32" width="8" height="7" fill="#6ee7b7" />
        </svg>
      );

    case "school":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          {/* Campus wings */}
          <rect x="8" y="23" width="32" height="16" rx="2" fill="#6366f1" fillOpacity="0.2" />
          <rect x="8" y="23" width="32" height="16" rx="2" stroke="#6366f1" strokeWidth="2.5" />
          {/* Bell Tower & Clock */}
          <path d="M20 23V14L24 10L28 14V23H20Z" fill="#818cf8" />
          <circle cx="24" cy="18" r="2" fill="#ffffff" />
          {/* Portico Entrance & Windows */}
          <rect x="22" y="31" width="4" height="8" fill="#4338ca" />
          <rect x="12" y="27" width="4" height="4" rx="0.5" fill="#fef08a" />
          <rect x="32" y="27" width="4" height="4" rx="0.5" fill="#fef08a" />
        </svg>
      );

    case "water_plant":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          {/* Twin filtration tanks */}
          <rect x="11" y="20" width="12" height="18" rx="3" fill="#06b6d4" fillOpacity="0.25" />
          <rect x="11" y="20" width="12" height="18" rx="3" stroke="#06b6d4" strokeWidth="2" />
          <rect x="25" y="20" width="12" height="18" rx="3" fill="#06b6d4" fillOpacity="0.25" />
          <rect x="25" y="20" width="12" height="18" rx="3" stroke="#06b6d4" strokeWidth="2" />
          {/* Connecting Pipe */}
          <path d="M17 26H31" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
          {/* Water droplet symbol */}
          <path
            d="M24 10C24 10 20 15 20 17.5C20 19.7 21.8 21.5 24 21.5C26.2 21.5 28 19.7 28 17.5C28 15 24 10 24 10Z"
            fill="#38bdf8"
          />
        </svg>
      );

    case "solar_array":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          {/* Angled solar panels */}
          <path
            d="M14 20L34 14L37 32L17 38L14 20Z"
            fill="#2563eb"
            fillOpacity="0.8"
            stroke="#60a5fa"
            strokeWidth="2"
          />
          {/* Grid lines */}
          <path d="M24 17L27 35" stroke="#93c5fd" strokeWidth="1.5" />
          <path d="M15.5 29L35.5 23" stroke="#93c5fd" strokeWidth="1.5" />
          {/* Sun / spark */}
          <circle cx="12" cy="12" r="3" fill="#fbbf24" />
        </svg>
      );

    case "park":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          {/* Pine & Deciduous tree cluster */}
          <circle cx="19" cy="22" r="8" fill="#15803d" />
          <circle cx="19" cy="22" r="6" fill="#22c55e" />
          <rect x="17.5" y="28" width="3" height="10" rx="1" fill="#78350f" />
          {/* Second tree */}
          <path d="M31 16L24 28H38L31 16Z" fill="#166534" />
          <path d="M31 22L25 32H37L31 22Z" fill="#15803d" />
          <rect x="29.5" y="32" width="3" height="6" rx="1" fill="#78350f" />
          {/* Flowers / bushes */}
          <circle cx="12" cy="35" r="2.5" fill="#f43f5e" />
          <circle cx="37" cy="35" r="2.5" fill="#facc15" />
        </svg>
      );

    case "recycling":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          {/* Plant building */}
          <rect x="11" y="24" width="26" height="15" rx="2" fill="#14b8a6" fillOpacity="0.2" />
          <rect x="11" y="24" width="26" height="15" rx="2" stroke="#14b8a6" strokeWidth="2.5" />
          {/* Recycling loop symbol */}
          <path
            d="M24 11L28 16H20L24 11ZM30 20L34 26H28L30 20ZM18 20L20 26H14L18 20Z"
            fill="#2dd4bf"
          />
          {/* Eco bin bay */}
          <rect x="15" y="30" width="7" height="9" fill="#0d9488" rx="1" />
          <rect x="26" y="30" width="7" height="9" fill="#0d9488" rx="1" />
        </svg>
      );

    case "transit_hub":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          {/* Modern shelter canopy */}
          <path d="M10 18L38 15V20L10 23V18Z" fill="#e11d48" />
          {/* Train / Bus front */}
          <rect x="14" y="23" width="20" height="16" rx="3" fill="#f43f5e" fillOpacity="0.3" />
          <rect x="14" y="23" width="20" height="16" rx="3" stroke="#f43f5e" strokeWidth="2" />
          {/* Windshield */}
          <rect x="17" y="26" width="14" height="6" rx="1" fill="#ffe4e6" />
          {/* Headlights */}
          <circle cx="18" cy="35" r="1.5" fill="#fef08a" />
          <circle cx="30" cy="35" r="1.5" fill="#fef08a" />
        </svg>
      );

    case "airport":
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          {/* Runway diagonal strip */}
          <path d="M8 40L40 8" stroke="#64748b" strokeWidth="9" strokeLinecap="round" />
          <path
            d="M12 36L36 12"
            stroke="#f8fafc"
            strokeWidth="1.5"
            strokeDasharray="3 3"
            strokeLinecap="round"
          />
          {/* Airplane silhouette */}
          <path
            d="M24 15L27 22H36L34 25H27L25 32L28 34V35L24 34L20 35V34L23 32L21 25H14L12 22H21L24 15Z"
            fill="#38bdf8"
          />
        </svg>
      );

    default:
      return (
        <svg
          width={pixelSize}
          height={pixelSize}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`shrink-0 rounded-lg shadow-inner ${className}`}
        >
          <rect width="48" height="48" rx="10" fill="#1e293b" />
          <rect
            x="12"
            y="12"
            width="24"
            height="24"
            rx="3"
            stroke="#64748b"
            strokeWidth="2"
            strokeDasharray="3 3"
          />
        </svg>
      );
  }
}
