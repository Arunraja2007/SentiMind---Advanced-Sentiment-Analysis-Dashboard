import unittest
import json
import io
from app import app

class SentimentAnalysisTestCase(unittest.TestCase):
    def setUp(self):
        # Configure app for testing
        app.config['TESTING'] = True
        self.client = app.test_client()

    def test_home_route(self):
        """Test if the home route renders successfully."""
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertIn(b'SentiMind', response.data)

    def test_analyze_single_positive(self):
        """Test analysis of a positive text."""
        payload = {"text": "I absolutely love this new update! It is fantastic and works perfectly."}
        response = self.client.post('/api/analyze', 
                                    data=json.dumps(payload), 
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data)
        
        self.assertTrue(data['success'])
        self.assertEqual(data['sentiment'], 'Positive')
        self.assertGreater(data['scores']['positive'], 0.0)
        self.assertGreaterEqual(data['scores']['compound'], 0.05)

    def test_analyze_single_negative(self):
        """Test analysis of a negative text."""
        payload = {"text": "This is terrible. The support is bad and everything is broken."}
        response = self.client.post('/api/analyze', 
                                    data=json.dumps(payload), 
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data)
        
        self.assertTrue(data['success'])
        self.assertEqual(data['sentiment'], 'Negative')
        self.assertGreater(data['scores']['negative'], 0.0)
        self.assertLessEqual(data['scores']['compound'], -0.05)

    def test_analyze_single_neutral(self):
        """Test analysis of a neutral text."""
        payload = {"text": "The box is blue. It has a square shape and weighs 5 pounds."}
        response = self.client.post('/api/analyze', 
                                    data=json.dumps(payload), 
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data)
        
        self.assertTrue(data['success'])
        self.assertEqual(data['sentiment'], 'Neutral')
        self.assertLess(data['scores']['compound'], 0.05)
        self.assertGreater(data['scores']['compound'], -0.05)

    def test_analyze_single_empty(self):
        """Test error state for empty input."""
        payload = {"text": ""}
        response = self.client.post('/api/analyze', 
                                    data=json.dumps(payload), 
                                    content_type='application/json')
        self.assertEqual(response.status_code, 400)
        data = json.loads(response.data)
        self.assertIn('error', data)

    def test_analyze_csv_bulk(self):
        """Test bulk sentiment analysis using simulated CSV file upload."""
        # Setup mock CSV content
        csv_content = (
            "id,review_text,rating\n"
            "1,This is the best purchase I have ever made,5\n"
            "2,The device arrived broken and support was unresponsive,1\n"
            "3,It is just a normal charger and does what it says,3\n"
        )
        
        # Simulate upload
        data = {
            'file': (io.BytesIO(csv_content.encode('utf-8')), 'test_reviews.csv'),
            'column': 'review_text'
        }
        
        response = self.client.post('/api/analyze-csv', 
                                    data=data, 
                                    content_type='multipart/form-data')
        self.assertEqual(response.status_code, 200)
        res_data = json.loads(response.data)
        
        self.assertTrue(res_data['success'])
        
        # Validate summary metrics
        summary = res_data['summary']
        self.assertEqual(summary['total'], 3)
        self.assertEqual(summary['positive'], 1)
        self.assertEqual(summary['negative'], 1)
        self.assertEqual(summary['neutral'], 1)
        self.assertAlmostEqual(summary['positive_pct'], 33.33, places=1)
        
        # Validate data fields added to rows
        rows = res_data['data']
        self.assertEqual(len(rows), 3)
        
        # Row 1 check (positive)
        self.assertEqual(rows[0]['sentiment'], 'Positive')
        self.assertIn('sentiment_compound', rows[0])
        self.assertIn('sentiment_positive', rows[0])
        
        # Row 2 check (negative)
        self.assertEqual(rows[1]['sentiment'], 'Negative')
        
        # Row 3 check (neutral)
        self.assertEqual(rows[2]['sentiment'], 'Neutral')

    def test_analyze_csv_missing_column(self):
        """Test error when selected column is not in CSV headers."""
        csv_content = "id,text\n1,Hello world\n"
        data = {
            'file': (io.BytesIO(csv_content.encode('utf-8')), 'test.csv'),
            'column': 'non_existent_column'
        }
        response = self.client.post('/api/analyze-csv', 
                                    data=data, 
                                    content_type='multipart/form-data')
        self.assertEqual(response.status_code, 400)
        res_data = json.loads(response.data)
        self.assertIn('error', res_data)

    def test_analyze_long_text_averaging(self):
        """Test that long texts (3+ sentences) return correct sentence breakdowns and use compound averaging."""
        payload = {
            "text": "The weather today is absolutely wonderful. However, the train ride was extremely frustrating and late. I sat next to a nice lady. The ticket price was rather expensive."
        }
        response = self.client.post('/api/analyze', 
                                    data=json.dumps(payload), 
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data)
        
        self.assertTrue(data['success'])
        self.assertIn('sentences', data)
        self.assertEqual(len(data['sentences']), 4)
        
        # Verify sentence 1 is positive
        self.assertEqual(data['sentences'][0]['sentiment'], 'Positive')
        # Verify sentence 2 is negative
        self.assertEqual(data['sentences'][1]['sentiment'], 'Negative')
        
        # Verify compound averaging formula matches
        sent_compounds = [s['scores']['compound'] for s in data['sentences']]
        expected_compound = round(sum(sent_compounds) / len(sent_compounds), 4)
        self.assertAlmostEqual(data['scores']['compound'], expected_compound, places=4)

    def test_sentiment_drivers_and_explanation(self):
        """Test that the response contains explanation metrics and lexical driver lists."""
        payload = {"text": "I love this wonderful project but the support was bad."}
        response = self.client.post('/api/analyze', 
                                    data=json.dumps(payload), 
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data)
        
        self.assertTrue(data['success'])
        self.assertIn('drivers', data)
        self.assertIn('positive', data['drivers'])
        self.assertIn('negative', data['drivers'])
        
        # Verify that positive drivers are detected
        pos_words = [d['word'] for d in data['drivers']['positive']]
        self.assertIn('love', pos_words)
        self.assertIn('wonderful', pos_words)
        
        # Verify that negative drivers are detected
        neg_words = [d['word'] for d in data['drivers']['negative']]
        self.assertIn('bad', neg_words)
        
        # Check sentence level drivers
        self.assertIn('sentences', data)
        self.assertGreater(len(data['sentences']), 0)
        first_sent = data['sentences'][0]
        self.assertIn('drivers', first_sent)
        self.assertIn('positive', first_sent['drivers'])
        self.assertIn('negative', first_sent['drivers'])

if __name__ == '__main__':
    unittest.main()
