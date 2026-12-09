const HtmlWebpackPlugin = require("html-webpack-plugin");
const HtmlInlineScriptPlugin = require("html-inline-script-webpack-plugin");
const TerserPlugin = require("terser-webpack-plugin");
const path = require("path");

module.exports = (env, argv) => ({
  mode: argv.mode === "production" ? "production" : "development",

  entry: {
    ui: "./src/index.tsx",
  },

  module: {
    parser: {
      javascript: {
        // Mermaid lazy-loads diagram implementations; eager mode keeps one Port upload file.
        dynamicImportMode: "eager",
      },
    },
    rules: [
      {
        test: /\.tsx?$/,
        use: {
          loader: "ts-loader",
          options: { transpileOnly: true },
        },
        exclude: /node_modules/,
      },
      {
        test: /\.css$/,
        use: [
          "style-loader",
          "css-loader",
          {
            loader: "postcss-loader",
            options: {
              postcssOptions: {
                plugins: [["postcss-preset-env", {}]],
              },
            },
          },
        ],
      },
      {
        test: /\.(png|jpg|gif|webp|svg)$/,
        loader: "url-loader",
        options: { limit: 8192 },
      },
    ],
  },

  optimization: {
    minimize: true,
    minimizer: [
      new TerserPlugin({
        terserOptions: {
          output: { ascii_only: true },
        },
      }),
    ],
    usedExports: true,
    // Port uploads a single inlined index.html; async chunks are not available at runtime.
    splitChunks: false,
  },

  resolve: { extensions: [".tsx", ".ts", ".jsx", ".js"] },

  output: {
    filename: "[name].js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "",
    globalObject: "self",
  },

  plugins: [
    new HtmlWebpackPlugin({
      template: "./src/index.html",
      filename: "index.html",
      chunks: ["ui"],
      cache: false,
      inject: "body",
    }),
    new HtmlInlineScriptPlugin({ scriptMatchPattern: [/ui/] }),
  ],

  devServer: {
    compress: true,
    port: 9000,
    static: { directory: path.join(__dirname, "dist") },
  },
});
