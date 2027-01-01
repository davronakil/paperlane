# typed: false
# frozen_string_literal: true

# Head-only source formula. There is no GitHub Release, tag, or notarized
# .app, so this cannot be a Homebrew cask and cannot ship a stable bottle.
class Paperlane < Formula
  desc "PDF reader, form filler, and signer for macOS"
  homepage "https://github.com/davronakil/paperlane"
  head "https://github.com/davronakil/paperlane.git", branch: "main"

  depends_on "node" => :build
  depends_on macos: :ventura

  def fetch
    system "npm", "ci"
  end

  def install
    unless which("swiftc") && which("iconutil") && which("codesign")
      odie "Paperlane needs Apple's command line tools. Run: xcode-select --install"
    end

    system "npm", "ci" unless (buildpath/"node_modules").exist?
    system "bash", "mac/build.sh"

    app = buildpath/"build/Paperlane.app"
    odie "The Paperlane.app build did not produce an executable" unless (app/"Contents/MacOS/Paperlane").exist?

    prefix.install app
    (bin/"paperlane").write <<~SH
      #!/bin/bash
      exec open "#{opt_prefix}/Paperlane.app" "$@"
    SH
  end

  def caveats
    <<~EOS
      Paperlane was built on this Mac and installed to:
        #{opt_prefix}/Paperlane.app

      Homebrew does not copy apps into /Applications. To show Paperlane in
      Applications, Spotlight, and Open With:

        mkdir -p ~/Applications
        ln -sfn #{opt_prefix}/Paperlane.app ~/Applications/Paperlane.app

      Then launch it with:
        paperlane
        open ~/Applications/Paperlane.app

      This formula builds from source with --HEAD because the project has no
      tagged release. `brew install paperlane` from Homebrew's default catalog
      does not install this app, and there is no cask: a cask would need a
      downloadable, preferably notarized, .app.

      The build is signed ad-hoc on this machine. It is trusted here and
      nowhere else.
    EOS
  end

  test do
    assert_predicate prefix/"Paperlane.app/Contents/MacOS/Paperlane", :exist?
  end
end
