# typed: false
# frozen_string_literal: true

# Source formula. There is no notarized .app, so this cannot be a Homebrew
# cask. The download is a pinned source tarball. A `head` spec is omitted on
# purpose: `--HEAD` is a Homebrew Tier 3 configuration, and after `mac/build.sh`
# Homebrew re-reads the git commit to name the keg. If that commit is missing
# or changed, the keg looks empty even though the app was built.
class Paperlane < Formula
  desc "PDF reader, form filler, and signer for macOS"
  homepage "https://github.com/davronakil/paperlane"
  url "https://github.com/davronakil/paperlane/archive/a5411d391f724702450abb2fb5baba0446ed0064.tar.gz"
  sha256 "5beb4c1e1204ba5541d190e286c767f2840d0825c808828660a817b9c150bd0c"
  version "1.0"
  license "MIT"

  depends_on "node" => :build
  depends_on macos: :ventura

  # npm downloads belong here: Homebrew runs fetch with network access, then
  # runs install offline.
  def fetch
    system "npm", "ci"
  end

  def install
    unless which("swiftc") && which("iconutil") && which("codesign")
      odie "Paperlane needs Apple's command line tools. Run: xcode-select --install"
    end

    # Older Homebrew may skip fetch. Newer Homebrew populates node_modules
    # during fetch and then forbids network access here.
    system "npm", "ci" unless (buildpath/"node_modules").exist?
    system "bash", "mac/build.sh"

    app = buildpath/"build/Paperlane.app"
    odie "The Paperlane.app build did not produce an executable" unless (app/"Contents/MacOS/Paperlane").exist?

    prefix.install app

    launcher = (buildpath/"mac/paperlane-brew.sh").read
    launcher.gsub!("@PAPERLANE_APP@", "#{opt_prefix}/Paperlane.app")
    (bin/"paperlane").write launcher
    (bin/"paperlane").chmod 0755
  end

  def caveats
    <<~EOS
      Paperlane was built on this Mac and installed to:
        #{opt_prefix}/Paperlane.app

      Finish putting it in Applications, Spotlight, and Open With:

        paperlane

      That command links the app into /Applications when that folder is
      writable, otherwise ~/Applications, and opens it. A later `paperlane`
      just opens the same copy. It will not replace a Paperlane.app that
      ./install.sh already put in Applications.

      Before `brew uninstall paperlane`, remove that link:

        paperlane --uninstall

      `brew install paperlane` from Homebrew's default catalog does not
      install this app, and there is no cask: a cask would need a
      downloadable, preferably notarized, .app.

      The build is signed ad-hoc on this machine. It is trusted here and
      nowhere else.
    EOS
  end

  test do
    assert_predicate prefix/"Paperlane.app/Contents/MacOS/Paperlane", :exist?
    assert_predicate bin/"paperlane", :executable?
    assert_match opt_prefix/"Paperlane.app", (bin/"paperlane").read
  end
end
