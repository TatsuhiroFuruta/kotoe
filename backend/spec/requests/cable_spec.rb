require "rails_helper"

# Kotoe は Action Cable（WebSocket）を使わないので、engine を読み込まず /cable を公開しない（issue 8-14）。
# upgrade 要求の応答（404）では確かめない。engine が有効でも、テストの要求は 404 になり区別できないため
# （2026-12-12 に実測。docs/superpowers/specs/2026-12-12-issue-8-14-close-action-cable-design.md）。
RSpec.describe "Action Cable", type: :request do
  it "/cable をルートに載せない（engine を読み込まない）" do
    paths = Rails.application.routes.routes.map { |route| route.path.spec.to_s }

    expect(paths.grep(%r{\A/cable})).to be_empty
  end
end
