import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { isAuthenticated } from "./basicAuth";
import {
  insertProjectSchema,
  insertCampaignSchema,
  insertAdvertiserSchema,
  insertTrafficSourceSchema,
  insertCampaignGroupSchema,
  projects,
  keywords,
  insertKeywordSchema,
} from "./shared/schema.js";
import { COUNTRIES, LANGUAGES } from "./shared/countries-languages.js";
import { z } from "zod";
// Google Keywords service integration
import axios from "axios";
import { OAuth2Client } from "google-auth-library";
import { handleProjectStatusChange } from './projectStatusMonitor.js';
import type { Project } from './shared/schema.js';

const MICRO_TOKEN_ID = 'micropets';
const TO_CURRENCY = 'usd';

// Google OAuth client setup
const googleOAuthClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI
);

async function getMicroToCurrencyPrice(tokenId: string, vsCurrency: string) {
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${tokenId}&vs_currencies=${vsCurrency}`;
  const response = await axios.get(url);
  if (
    response.data &&
    response.data[tokenId] &&
    response.data[tokenId][vsCurrency]
  ) {
    return response.data[tokenId][vsCurrency];
  }
  throw new Error(`Token ID '${tokenId}' or currency '${vsCurrency}' not found in CoinGecko response.`);
}

function convertMicroToCurrency(amountMicro: number) {
  const usdrate = Number(process.env.USD_RATE) || 87.67;
  return Number((Number(amountMicro) / 1000000) / usdrate).toFixed(2);
}

async function getGoogleAccessToken() {
  googleOAuthClient.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
  const { token } = await googleOAuthClient.getAccessToken();
  if (!token) throw new Error("Google OAuth Token error");
  return token;
}

async function generateKeywordIdeas(
  keywords: string[],
  languageId: number,
  locationIds: number[],
  keywordCount: number,
  minbidUsd: number,
  minkeywordvolume: number
) {
  const accessToken = await getGoogleAccessToken();
  const customerId = process.env.GOOGLE_CUSTOMER_ID;
  const loginCustomerId = process.env.GOOGLE_LOGIN_CUSTOMER_ID || customerId;
  const url = `https://googleads.googleapis.com/v20/customers/${customerId}:generateKeywordIdeas`;
  
  const body = {
    keywordSeed: { keywords },
    geoTargetConstants: locationIds.map(id => `geoTargetConstants/${id}`),
    language: `languageConstants/${languageId}`,
    includeAdultKeywords: false,
    keywordPlanNetwork: "GOOGLE_SEARCH_AND_PARTNERS"
  };

  // Get token:micropets price
  const coinGeckoRate = await getMicroToCurrencyPrice(MICRO_TOKEN_ID, TO_CURRENCY);

  // Google Ads API call
  const resp = await axios.post(url, body, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "developer-token": process.env.GOOGLE_DEVELOPER_TOKEN,
      "login-customer-id": loginCustomerId,
      "Content-Type": "application/json"
    }
  });

  let keywordIdeas = resp.data.results || [];

  // Enrich every result with highTopOfPageBidUSD conversion
  keywordIdeas = keywordIdeas.map((result: any) => {
    const metrics = result.keywordIdeaMetrics || {};
    const enrichedMetrics = { ...metrics };

    // Convert micros to USD
    if (metrics.highTopOfPageBidMicros !== undefined) {
      enrichedMetrics.highTopOfPageBidUSD = convertMicroToCurrency(
        metrics.highTopOfPageBidMicros
      );
    }
    if (metrics.lowTopOfPageBidMicros !== undefined) {
      enrichedMetrics.lowTopOfPageBidUSD = convertMicroToCurrency(
        metrics.lowTopOfPageBidMicros
      );
    }
    return {
      ...result,
      keywordIdeaMetrics: enrichedMetrics
    };
  });

  // Filter on the enriched USD value and avgMonthlySearches
  keywordIdeas = keywordIdeas.filter((result: any) => {
    const metrics = result.keywordIdeaMetrics || {};
    const avgMonthlySearches = Number(metrics.avgMonthlySearches || 0);
    const highTopOfPageBidUSD = Number(metrics.highTopOfPageBidUSD || 0);

    return (
      avgMonthlySearches >= minkeywordvolume &&
      highTopOfPageBidUSD >= minbidUsd
    );
  });

  return {
    results: keywordIdeas,
    micropetsToUsdRate: coinGeckoRate
  };
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Test endpoint to trigger enhanced keyword generation with CoinGecko integration (placed before auth)
  app.post("/api/test-keywords", async (req, res) => {
    try {
      console.log("\n🔧 TEST ENDPOINT: Enhanced keyword generation with CoinGecko triggered");
      console.log("Request body:", JSON.stringify(req.body, null, 2));
      
      const { 
        keywords = ["veterinario roma"], 
        country = "IT", 
        language = "it", 
        count = 5,
        minbidUsd,
        minkeywordvolume
      } = req.body;
      
      console.log("\n📋 [TEST] Parameters received:");
      console.log(`   🎯 Keywords: ${keywords.join(', ')}`);
      console.log(`   🌍 Country: ${country}`);
      console.log(`   🗣️ Language: ${language}`);
      console.log(`   📊 Count: ${count}`);
      if (minbidUsd) console.log(`   💰 Min Bid USD: $${minbidUsd}`);
      if (minkeywordvolume) console.log(`   📈 Min Volume: ${minkeywordvolume}`);
      
      // Use Google Keyword Planner API for testing
      let result = [];
      try {
        // Use English and US as defaults for test endpoint
        const keywordData = await generateKeywordIdeas(
          keywords,
          1000, // English language ID
          [2840], // US location ID  
          count,
          minbidUsd || 0.5,
          minkeywordvolume || 100
        );

        result = keywordData.results.map((item: any) => {
          const metrics = item.keywordIdeaMetrics || {};
          const text = item.keywordAnnotation?.keyword?.keywordMatchType ? 
            item.keywordAnnotation.keyword.text : item.text;
          
          return {
            text: text,
            avgMonthlySearches: metrics.avgMonthlySearches || 0,
            competitionIndex: metrics.competitionIndex || 0,
            highTopOfPageBidMicros: metrics.highTopOfPageBidMicros || 0,
            highTopOfPageBidUSD: metrics.highTopOfPageBidUSD || 0,
            coinGeckoRate: keywordData.micropetsToUsdRate
          };
        });

        console.log(`✅ Google Keyword Planner returned ${result.length} keywords`);
      } catch (error) {
        console.error("❌ Google Keyword Planner API failed:", error);
        result = []; // Return empty on error
      }
      
      console.log("\n🎉 [TEST] Keyword generation completed successfully!");
      console.log(`   📊 Results returned: ${result.length}`);
      
      res.json({
        success: true,
        message: "Enhanced keyword generation completed - check console logs for CoinGecko integration details",
        result: result,
        metadata: {
          totalResults: result.length,
          hasFiltering: !!(minbidUsd || minkeywordvolume),
          filters: {
            minbidUsd: minbidUsd || null,
            minkeywordvolume: minkeywordvolume || null
          }
        }
      });
    } catch (error: any) {
      console.error("❌ [TEST] ENDPOINT ERROR:", error.message);
      console.error("   📋 Error details:", error);
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  });

  // Countries and Languages endpoints for project creation
  app.get("/api/countries", (req, res) => {
    res.json(COUNTRIES);
  });

  app.get("/api/languages", (req, res) => {
    res.json(LANGUAGES);
  });

  // Auth routes
  app.get("/api/auth/user", isAuthenticated, async (req: any, res) => {
    try {
      // For basic auth, return the user from the request
      res.json({
        id: req.user.id,
        email: req.user.email,
        firstName: req.user.firstName,
        lastName: req.user.lastName
      });
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Basic auth status endpoint
  app.get("/api/auth/status", isAuthenticated, (req: any, res) => {
    res.json({
      authenticated: true,
      user: {
        id: req.user.id,
        email: req.user.email,
        firstName: req.user.firstName,
        lastName: req.user.lastName
      }
    });
  });

  // Project routes
  app.get("/api/projects", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const projects = await storage.getProjects(userId);
      res.json(projects);
    } catch (error) {
      console.error("Error fetching projects:", error);
      res.status(500).json({ message: "Failed to fetch projects" });
    }
  });

  app.get("/api/projects/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const projectId = parseInt(req.params.id);
      const project = await storage.getProject(projectId, userId);

      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      res.json(project);
    } catch (error) {
      console.error("Error fetching project:", error);
      res.status(500).json({ message: "Failed to fetch project" });
    }
  });

  app.post("/api/projects", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const projectData = insertProjectSchema.parse(req.body);
      const project = await storage.createProject(projectData, userId);

      // Auto-generate keywords if project status is active
      if (project.status === "active") {
        await handleProjectStatusChange({
          project,
          previousStatus: 'draft',
          newStatus: 'active'
        }, storage, userId);
      }

      res.status(201).json(project);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res
          .status(400)
          .json({ message: "Invalid project data", errors: error.errors });
      }
      console.error("Error creating project:", error);
      res.status(500).json({ message: "Failed to create project" });
    }
  });

  app.put("/api/projects/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const projectId = parseInt(req.params.id);
      const projectData = insertProjectSchema.partial().parse(req.body);
      const project = await storage.updateProject(
        projectId,
        projectData,
        userId,
      );

      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      res.json(project);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res
          .status(400)
          .json({ message: "Invalid project data", errors: error.errors });
      }
      console.error("Error updating project:", error);
      res.status(500).json({ message: "Failed to update project" });
    }
  });

  app.patch("/api/projects/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const projectId = parseInt(req.params.id);
      const projectData = insertProjectSchema.partial().parse(req.body);

      // Get the previous project state to check if status is changing to active
      const previousProject = await storage.getProject(projectId, userId);
      const project = await storage.updateProject(
        projectId,
        projectData,
        userId,
      );

      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      // Auto-generate keywords if status changed to active
      if (
        projectData.status === "active" &&
        previousProject?.status !== "active"
      ) {
        await handleProjectStatusChange({
          project,
          previousStatus: previousProject?.status || 'draft',
          newStatus: 'active'
        }, storage, userId);
      }

      res.json(project);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res
          .status(400)
          .json({ message: "Invalid project data", errors: error.errors });
      }
      console.error("Error updating project:", error);
      res.status(500).json({ message: "Failed to update project" });
    }
  });

  app.delete("/api/projects/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const projectId = parseInt(req.params.id);
      const deleted = await storage.deleteProject(projectId, userId);

      if (!deleted) {
        return res.status(404).json({ message: "Project not found" });
      }

      res.status(204).send();
    } catch (error) {
      console.error("Error deleting project:", error);
      res.status(500).json({ message: "Failed to delete project" });
    }
  });

  // Create and return an http server for Vite integration or production
  const server = createServer(app);
  return server;
}
