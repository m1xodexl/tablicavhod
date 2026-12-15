import {
  faTriangleExclamation,
  faRightLeft,
  faChartColumn,
  faCheck,
  faCircleCheck,
  faChevronDown,
  faChevronLeft,
  faChevronRight,
  faCompress,
  faExpand,
  faCopy,
  faDownload,
  faBars,
  faEye,
  faSliders,
  faFileExcel,
  faChartPie,
  faSpinner,
  faRightFromBracket,
  faCommentDots,
  faMoon,
  faPen,
  faPhone,
  faPlay,
  faPlus,
  faPowerOff,
  faRotateLeft,
  faClockRotateLeft,
  faMagnifyingGlass,
  faPaperPlane,
  faGear,
  faSun,
  faCloudSun,
  faTable,
  faTags,
  faTrashCan,
  faUserCheck,
  faUsers,
  faWallet,
  faXmark,
  faRotate,
  faChartLine,
  faReceipt,
  faPercent,
  faRubleSign,
  faClock,
  faCoins,
  faListCheck,
  faLock,
  faInbox,
  type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';

function solid({ icon: [width, height, , , paths] }: IconDefinition) {
  return function SolidIcon({ className }: { className?: string }) {
    return (
      <svg
        aria-hidden="true"
        focusable="false"
        className={className}
        viewBox={['0 0', width, height].join(' ')}
        fill="currentColor"
      >
        {(Array.isArray(paths) ? paths : [paths]).map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    );
  };
}

export const AlertTriangle = solid(faTriangleExclamation);
export const ArrowRightLeft = solid(faRightLeft);
export const BarChart3 = solid(faChartColumn);
export const Check = solid(faCheck);
export const CheckCircle2 = solid(faCircleCheck);
export const ChevronDown = solid(faChevronDown);
export const ChevronLeft = solid(faChevronLeft);
export const ChevronRight = solid(faChevronRight);
export const ChevronsDownUp = solid(faCompress);
export const ChevronsUpDown = solid(faExpand);
export const Copy = solid(faCopy);
export const Download = solid(faDownload);
export const Filter = solid(faSliders);
export const Menu = solid(faBars);
export const Eye = solid(faEye);
export const FileSpreadsheet = solid(faFileExcel);
export const LayoutDashboard = solid(faChartPie);
export const Loader2 = solid(faSpinner);
export const LogOut = solid(faRightFromBracket);
export const MessageSquareText = solid(faCommentDots);
export const Moon = solid(faMoon);
export const Pencil = solid(faPen);
export const Phone = solid(faPhone);
export const Play = solid(faPlay);
export const Plus = solid(faPlus);
export const Power = solid(faPowerOff);
export const RotateCcw = solid(faRotateLeft);
export const ScrollText = solid(faClockRotateLeft);
export const Search = solid(faMagnifyingGlass);
export const Send = solid(faPaperPlane);
export const Settings = solid(faGear);
export const Sun = solid(faSun);
export const Sunset = solid(faCloudSun);
export const Table2 = solid(faTable);
export const Tags = solid(faTags);
export const Trash2 = solid(faTrashCan);
export const UserCheck = solid(faUserCheck);
export const Users = solid(faUsers);
export const Wallet = solid(faWallet);
export const X = solid(faXmark);
export const Rotate = solid(faRotate);
export const Profit = solid(faChartLine);
export const Receipt = solid(faReceipt);
export const Percent = solid(faPercent);
export const Ruble = solid(faRubleSign);
export const Clock = solid(faClock);
export const Coins = solid(faCoins);
export const Status = solid(faListCheck);
export const Lock = solid(faLock);
export const Inbox = solid(faInbox);
