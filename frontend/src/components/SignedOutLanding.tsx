import React from 'react';
import { ArrowRight, Camera, Cloud, Mic, PenTool, Users } from 'lucide-react';
import { CHIBI_ROSTER, HERO_STUDIO_IMAGE } from '../data/chibiRoster';
import { AnvaLogo } from './AnvaLogo';

interface SignedOutLandingProps {
  onSignIn: () => void;
  onContinueGuest: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export const SignedOutLanding: React.FC<SignedOutLandingProps> = ({
  onSignIn,
  onContinueGuest,
  isSigningIn,
  notice,
}) => {
  return (
    <div className="h-screen w-full overflow-y-auto bg-[#F2F4F7] text-[#111827] flex flex-col">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="flex items-center whitespace-nowrap shrink-0"
            aria-label="ANCAV World"
          >
            <AnvaLogo size="md" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Tính năng
            </a>
            <a href="#chibi" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Nhân vật Chibi
            </a>
            <a href="#drive" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Google Drive
            </a>
          </nav>

          <button
            type="button"
            onClick={onContinueGuest}
            className="px-4 py-2 text-xs font-semibold text-[#111827] bg-[#FACC15] hover:bg-yellow-400 transition-colors whitespace-nowrap shrink-0"
          >
            Vào phòng học
          </button>
        </div>
      </header>

      {/* Main Split Hero */}
      <main id="top" className="flex-1 mx-auto w-full max-w-6xl px-6 py-10 lg:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold tracking-wider text-[#2563EB] uppercase">
              Không gian học trực tuyến · Talos-II Co-Working
            </p>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl lg:text-[42px] font-extrabold leading-[1.12] tracking-tight text-[#111827] [text-wrap:balance]">
              Bảng trắng mở rộng cùng nhân vật Chibi và bút XP-Pen
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 max-w-xl">
              Học online cùng bạn bè trong không gian công nghiệp hiện đại: hóa thân thành Nian, Dusk và các sinh vật đậu dễ thương với hoạt ảnh idle sống động, bật micro trò chuyện trực tiếp, viết vẽ bằng bút cảm ứng lực và lưu bài giảng lên Google Drive.
            </p>

            {/* Auth Connect Card */}
            <div
              id="drive"
              className="mt-7 bg-white border border-slate-200 p-5 sm:p-6 shadow-sm"
            >
              <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
                  <Cloud className="h-4 w-4 text-[#2563EB]" />
                  <span>Kết nối Google Drive</span>
                </div>
                <span className="font-mono-tech text-xs text-slate-500">Đồng bộ bài giảng</span>
              </div>

              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                Đăng nhập bằng tài khoản Google để lưu lại toàn bộ bài giảng trên bảng trắng vào Google Drive, mở tiếp các phiên học cũ hoặc nhập sẵn hình ảnh tài liệu từ Drive lên bảng.
              </p>

              {notice && (
                <div
                  role="alert"
                  className="mt-3 px-3.5 py-2.5 bg-amber-50 border border-amber-200 text-xs text-amber-900"
                >
                  {notice}
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="gsi-material-button"
                  aria-label="Sign in with Google"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        className="block w-full h-full"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isSigningIn ? 'Đang đăng nhập...' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={onContinueGuest}
                  className="inline-flex items-center gap-2 h-11 px-4 text-sm font-semibold text-white bg-[#111827] hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Vào bảng trắng ngay</span>
                  <ArrowRight className="h-4 w-4 text-[#FACC15]" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Visual Showcase */}
          <div className="lg:col-span-6 flex flex-col">
            <div className="relative flex-1 min-h-[300px] bg-[#111827] border border-slate-200 overflow-hidden">
              <img
                src={HERO_STUDIO_IMAGE}
                alt="Không gian học trực tuyến ANCAV World phong cách Endfield × Ananta"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#111827]/85 via-[#111827]/20 to-transparent" />
              <div className="absolute top-0 left-0 h-1.5 w-full flex">
                <div className="w-28 bg-[#FACC15]" />
                <div className="w-14 bg-[#2563EB]" />
              </div>
              <div className="absolute bottom-0 inset-x-0 p-5 text-white">
                <p className="font-display text-lg font-bold">
                  Phòng học tương tác không gian mở
                </p>
                <p className="mt-1 text-xs text-slate-200 leading-relaxed">
                  Góc nhìn 2D chuẩn xác cho viết vẽ và góc nghiêng 3D sống động khi di chuyển cùng các sinh vật Talos-II.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 4-column Feature Strip below Hero */}
        <section id="features" className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 p-4">
            <PenTool className="h-5 w-5 text-[#2563EB]" />
            <h2 className="mt-3 font-display text-sm font-bold text-[#111827]">
              Hỗ trợ bút lực XP-Pen
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Đọc trực tiếp lực nhấn và độ nghiêng bút cảm ứng, nét chữ thanh đậm tự nhiên ở mọi vùng bảng.
            </p>
          </div>
          <div className="bg-white border border-slate-200 p-4">
            <Users className="h-5 w-5 text-[#2563EB]" />
            <h2 className="mt-3 font-display text-sm font-bold text-[#111827]">
              Nhân vật Chibi sống động
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Hóa thân thành Nian, Dusk hoặc các bé đậu dễ thương với nhiều dáng idle vui nhộn, đi bộ hoặc bám theo giáo viên.
            </p>
          </div>
          <div className="bg-white border border-slate-200 p-4">
            <Mic className="h-5 w-5 text-[#2563EB]" />
            <h2 className="mt-3 font-display text-sm font-bold text-[#111827]">
              Micro nhóm & Reaction
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Bật micro trò chuyện trực tiếp như Google Meet kèm nút nhấn cảm xúc nổi ngay trên đầu nhân vật.
            </p>
          </div>
          <div className="bg-white border border-slate-200 p-4">
            <Camera className="h-5 w-5 text-[#2563EB]" />
            <h2 className="mt-3 font-display text-sm font-bold text-[#111827]">
              Camera game đa góc
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Chuyển mượt giữa góc nhìn 2D phẳng, góc nghiêng 3D Isometric, bám sát giáo viên hoặc xoay tự do.
            </p>
          </div>
        </section>

        {/* Chibi Character & Cute Bean Roster Preview */}
        <section id="chibi" className="mt-10 pt-8 border-t border-slate-200">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#111827]">
              Nhân vật chính Nian & Dusk · Cùng Đậu & Bé Đậu đồng tông
            </h2>
            <span className="text-xs text-slate-500">
              10 hoạt ảnh idle kiểu game anime · Các nhân vật khác sẽ tiếp tục phát triển sau
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {CHIBI_ROSTER.map((char) => (
              <div
                key={char.id}
                className="bg-white border border-slate-200 p-3 flex flex-col items-center text-center"
              >
                <div className="w-24 h-24 overflow-hidden flex items-center justify-center bg-white">
                  <img
                    src={char.image}
                    alt={`Nhân vật ${char.name}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain animate-anime-breathe"
                  />
                </div>
                <p className="mt-2 font-display text-sm font-bold text-[#111827]">{char.name}</p>
                <p className="mt-0.5 text-[11px] text-slate-500 inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: char.accentColor }}
                  />
                  <span>{char.paletteLabel}</span>
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
};
